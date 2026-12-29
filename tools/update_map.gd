# Uso unico: godot --rendering-driver opengl3 -s tools/update_map.gd
# Toglie i tre edifici "Fronte", ci rimette il bosco.
extends SceneTree

const AREA := Rect2(29.5, -182, 24, 121)   # x, z

var root_node: Node3D
var rng := RandomNumberGenerator.new()

func _init():
	rng.seed = 7
	root_node = load("res://main.tscn").instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	if root_node.has_node("Bosco/ZonaFronte"):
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
