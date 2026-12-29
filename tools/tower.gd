# Uso: godot --rendering-driver opengl3 -s tools/tower.gd
# Sposta la torretta sopra la baracca, con la scala all'interno.
extends SceneTree

const DECK := 7.0
const LADDER := Vector3(2.1, 0, 2.85)

var root_node: Node3D

func _init():
	root_node = load("res://main.tscn").instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	for n in root_node.get_children():
		# la vecchia torretta e le due falde del tetto
		var roof: bool = n is MeshInstance3D and absf(n.position.y - 4.0) < 0.1 and absf(absf(n.position.x) - 2.2) < 0.1
		if n.name == "Torretta" or roof:
			root_node.remove_child(n)
			n.free()
	tower()
	var packed := PackedScene.new()
	packed.pack(root_node)
	print("salvato: ", ResourceSaver.save(packed, "res://main.tscn"))
	quit()

func add(n: Node, parent: Node, label: String) -> Node:
	n.name = label
	parent.add_child(n, true)
	n.owner = root_node
	return n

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

func box(parent: Node, at: Vector3, size: Vector3, mat: Material):
	var mesh := BoxMesh.new()
	mesh.size = size
	var n := add(MeshInstance3D.new(), parent, "Piano") as MeshInstance3D
	n.mesh = mesh
	n.material_override = mat
	n.position = at

func tower():
	var tw := add(Node3D.new(), root_node, "Torretta") as Node3D
	var wood := material("planks.jpg", Color(0.7, 0.6, 0.5))
	var metal := material("rust.jpg", Color(0.6, 0.6, 0.65))
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color(0.02, 0.015, 0.01)
	var body := add(StaticBody3D.new(), tw, "Collisioni")
	var top := Vector3(0, DECK, 0)
	box(tw, Vector3(0, 3.46, 0), Vector3(8.8, 0.12, 6.8), wood)    # tetto piano
	box(tw, Vector3(0, DECK - 0.1, 0), Vector3(6.4, 0.2, 6.0), wood)
	box(tw, Vector3(0, DECK + 2.7, 0), Vector3(6.8, 0.18, 6.4), metal)
	# botole: soffitto, tetto e piattaforma
	for y in [3.19, 3.53, DECK + 0.01]:
		box(tw, Vector3(LADDER.x, y, 2.55), Vector3(0.9, 0.02, 0.8), dark)
	var c := [Vector3(-3.1, 0, -2.9), Vector3(3.1, 0, -2.9), Vector3(3.1, 0, 2.9), Vector3(-3.1, 0, 2.9)]
	for i in 4:
		var a: Vector3 = c[i]
		var b: Vector3 = c[(i + 1) % 4]
		var low := Vector3(0, 3.5, 0)
		beam(tw, a + low, a + top, 0.22, wood)
		beam(tw, a + low, b + top, 0.08, wood)
		beam(tw, b + low, a + top, 0.08, wood)
		beam(tw, a + top, a + top + Vector3(0, 2.6, 0), 0.12, wood)
		for h in [0.55, 1.1]:
			beam(tw, a + top + Vector3(0, h, 0), b + top + Vector3(0, h, 0), 0.08, wood)
		# parapetto solido, per non cadere
		var shape := BoxShape3D.new()
		var along := absf(a.x - b.x) > 1.0
		shape.size = Vector3(6.4, 1.6, 0.15) if along else Vector3(0.15, 1.6, 6.0)
		var wall := add(CollisionShape3D.new(), body, "Parapetto") as CollisionShape3D
		wall.shape = shape
		wall.position = (a + b) / 2 + top + Vector3(0, 0.8, 0)
	for x in [-0.3, 0.3]:
		beam(tw, LADDER + Vector3(x, 0, 0), LADDER + Vector3(x, DECK + 1.0, 0), 0.07, metal)
	for i in 23:
		var rung := LADDER + Vector3(0, 0.3 * (i + 1), 0)
		beam(tw, rung - Vector3(0.3, 0, 0), rung + Vector3(0.3, 0, 0), 0.04, metal)
	var base := DECK + 2.8
	beam(tw, Vector3(0, base, 0), Vector3(0, base + 5.8, 0), 0.12, metal)
	for h in [2.3, 3.5, 4.7]:
		var w: float = (6.3 - h) * 0.25
		beam(tw, Vector3(-w, base + h, 0), Vector3(w, base + h, 0), 0.05, metal)
	var red := StandardMaterial3D.new()
	red.emission_enabled = true
	red.emission = Color(1, 0.05, 0.02)
	red.emission_energy_multiplier = 4.0
	var ball := SphereMesh.new()
	ball.radius = 0.14
	ball.height = 0.28
	var spot := add(MeshInstance3D.new(), tw, "Spia") as MeshInstance3D
	spot.mesh = ball
	spot.material_override = red
	spot.position.y = base + 5.9
	var light := add(OmniLight3D.new(), tw, "LuceSpia") as OmniLight3D
	light.light_color = Color(1, 0.1, 0.05)
	light.omni_range = 7.0
	light.position.y = base + 5.9
