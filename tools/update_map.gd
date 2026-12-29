# Uso unico: godot --rendering-driver opengl3 -s tools/update_map.gd
# Toglie i tre edifici "Fronte", ci rimette il bosco e aggiunge la torretta alla base.
extends SceneTree

const AREA := Rect2(29.5, -182, 24, 121)   # x, z
const TOWER := Vector3(-9, 0, 10)

var root_node: Node3D
var rng := RandomNumberGenerator.new()

func _init():
	rng.seed = 7
	root_node = load("res://main.tscn").instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	if root_node.has_node("Torretta"):
		quit()
		return
	var fronte := root_node.get_node("Fronte")
	root_node.remove_child(fronte)
	fronte.free()
	var removed := 0
	for s in root_node.find_children("*", "CollisionShape3D", true, false):
		var p := pos(s)
		if AREA.has_point(Vector2(p.x, p.z)) and str(root_node.get_path_to(s)).begins_with("@"):
			s.get_parent().remove_child(s)
			s.free()
			removed += 1
	print("collisioni rimosse: ", removed)
	forest()
	tower()
	var packed := PackedScene.new()
	packed.pack(root_node)
	print("salvato: ", ResourceSaver.save(packed, "res://main.tscn"))
	quit()

func pos(n: Node3D) -> Vector3:
	var t := n.transform
	var p := n.get_parent()
	while p != root_node:
		t = p.transform * t
		p = p.get_parent()
	return t.origin

func add(n: Node, parent: Node, label: String) -> Node:
	n.name = label
	parent.add_child(n, true)
	n.owner = root_node
	return n

func forest():
	var zone: Node = root_node.get_node("Bosco/Zona1_-2")
	var source: MultiMesh = zone.get_node("Alberi").multimesh
	var trunk: CollisionShape3D = zone.get_node("Tronchi/Tronco")
	var here := add(Node3D.new(), root_node.get_node("Bosco"), "ZonaFronte")
	var body := add(StaticBody3D.new(), here, "Tronchi")
	var spots: Array[Transform3D] = []
	var x := AREA.position.x + 2.0
	while x < AREA.end.x:
		var z := AREA.position.y
		while z < AREA.end.y:
			var at := Vector3(x + rng.randf_range(-1.5, 1.5), 0, z + rng.randf_range(-1.5, 1.5))
			var t := source.get_instance_transform(rng.randi() % source.instance_count)
			t.origin = Vector3(at.x, t.origin.y, at.z)
			spots.append(t)
			var c := add(CollisionShape3D.new(), body, "Tronco") as CollisionShape3D
			c.shape = trunk.shape
			c.position = Vector3(at.x, trunk.position.y, at.z)
			z += 4.3
		x += 4.3
	multi(source, spots, here, "Alberi")
	var grass: MultiMesh = root_node.get_node("Erba").multimesh
	var tufts: Array[Transform3D] = []
	for i in 1800:
		var t := grass.get_instance_transform(rng.randi() % grass.instance_count)
		t.origin = Vector3(rng.randf_range(AREA.position.x, AREA.end.x), t.origin.y, rng.randf_range(AREA.position.y, AREA.end.y))
		tufts.append(t)
	var g := multi(grass, tufts, here, "Sottobosco")
	g.material_override = root_node.get_node("Erba").material_override
	print("alberi aggiunti: ", spots.size())

func multi(source: MultiMesh, list: Array[Transform3D], parent: Node, label: String) -> MultiMeshInstance3D:
	var m := MultiMesh.new()
	m.transform_format = MultiMesh.TRANSFORM_3D
	m.mesh = source.mesh
	m.instance_count = list.size()
	for i in list.size():
		m.set_instance_transform(i, list[i])
	var node := add(MultiMeshInstance3D.new(), parent, label) as MultiMeshInstance3D
	node.multimesh = m
	return node

func material(texture: String, color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = load("res://assets/gen/" + texture)
	m.albedo_color = color
	m.uv1_triplanar = true
	return m

# trave fra due punti
func beam(parent: Node, a: Vector3, b: Vector3, width: float, mat: Material):
	var mesh := BoxMesh.new()
	mesh.size = Vector3(width, a.distance_to(b), width)
	var n := add(MeshInstance3D.new(), parent, "Trave") as MeshInstance3D
	n.mesh = mesh
	n.material_override = mat
	var y := (b - a).normalized()
	var x := y.cross(Vector3.BACK if absf(y.z) < 0.9 else Vector3.RIGHT).normalized()
	n.transform = Transform3D(Basis(x, y, x.cross(y)), (a + b) / 2)

func tower():
	# via gli alberi troppo vicini alla torretta
	for body in root_node.get_node("Bosco").find_children("Tronchi", "StaticBody3D", true, false):
		var mm: MultiMesh = body.get_parent().get_node("Alberi").multimesh
		for i in mm.instance_count:
			var t := mm.get_instance_transform(i)
			if Vector2(t.origin.x - TOWER.x, t.origin.z - TOWER.z).length() < 4.5:
				mm.set_instance_transform(i, Transform3D(Basis().scaled(Vector3.ZERO), t.origin))
		for c in body.get_children():
			if Vector2(c.position.x - TOWER.x, c.position.z - TOWER.z).length() < 4.5:
				body.remove_child(c)
				c.free()
	var tw := add(Node3D.new(), root_node, "Torretta") as Node3D
	tw.position = TOWER
	var wood := material("planks.jpg", Color(0.7, 0.6, 0.5))
	var metal := material("rust.jpg", Color(0.6, 0.6, 0.65))
	var body := add(StaticBody3D.new(), tw, "Collisioni")
	var corners := [Vector3(-1, 0, -1), Vector3(1, 0, -1), Vector3(1, 0, 1), Vector3(-1, 0, 1)]
	for i in 4:
		var a: Vector3 = corners[i] * 1.6
		var b: Vector3 = corners[(i + 1) % 4] * 1.6
		var up := Vector3(0, 8, 0)
		beam(tw, a, corners[i] * 1.2 + up, 0.22, wood)
		for level in 2:
			var low := Vector3(0, level * 3.8 + 0.3, 0)
			var high := low + Vector3(0, 3.6, 0)
			var k0 := 1.0 - 0.25 * low.y / 8.0
			var k1 := 1.0 - 0.25 * high.y / 8.0
			beam(tw, a * k0 + low, b * k1 + high, 0.08, wood)
			beam(tw, b * k0 + low, a * k1 + high, 0.08, wood)
		var p: Vector3 = corners[i] * 1.7 + up
		var q: Vector3 = corners[(i + 1) % 4] * 1.7 + up
		beam(tw, p, p + Vector3(0, 2.6, 0), 0.12, wood)
		for h in [0.6, 1.1]:
			beam(tw, p + Vector3(0, h, 0), q + Vector3(0, h, 0), 0.08, wood)
		var shape := CylinderShape3D.new()
		shape.radius = 0.18
		shape.height = 4.0
		var c := add(CollisionShape3D.new(), body, "Gamba") as CollisionShape3D
		c.shape = shape
		c.position = a * 0.95 + Vector3(0, 2, 0)
	for slab in [[8.0, 3.7, wood], [10.7, 4.2, metal]]:
		var mesh := BoxMesh.new()
		mesh.size = Vector3(slab[1], 0.18, slab[1])
		var n := add(MeshInstance3D.new(), tw, "Piano") as MeshInstance3D
		n.mesh = mesh
		n.material_override = slab[2]
		n.position.y = slab[0]
	# scala a pioli
	for x in [-0.35, 0.35]:
		beam(tw, Vector3(x, 0, 1.9), Vector3(x, 8, 1.5), 0.07, metal)
	for i in 22:
		var k := (i + 1) / 23.0
		beam(tw, Vector3(-0.35, 8 * k, 1.9 - 0.4 * k), Vector3(0.35, 8 * k, 1.9 - 0.4 * k), 0.04, metal)
	# antenna
	beam(tw, Vector3(0, 10.7, 0), Vector3(0, 16.5, 0), 0.12, metal)
	for h in [13.0, 14.2, 15.4]:
		var w: float = (17.0 - h) * 0.25
		beam(tw, Vector3(-w, h, 0), Vector3(w, h, 0), 0.05, metal)
	var red := StandardMaterial3D.new()
	red.emission_enabled = true
	red.emission = Color(1, 0.05, 0.02)
	red.emission_energy_multiplier = 4.0
	var ball := SphereMesh.new()
	ball.radius = 0.14
	ball.height = 0.28
	var lamp := add(MeshInstance3D.new(), tw, "Spia") as MeshInstance3D
	lamp.mesh = ball
	lamp.material_override = red
	lamp.position.y = 16.6
	var light := add(OmniLight3D.new(), tw, "LuceSpia") as OmniLight3D
	light.light_color = Color(1, 0.1, 0.05)
	light.omni_range = 7.0
	light.position.y = 16.6
