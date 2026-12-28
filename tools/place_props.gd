# Crea props.tscn: godot --headless --path . -s tools/place_props.gd
extends SceneTree
# [modello, x, z, y base, rotazione in gradi, altezza in metri (0 = originale), collisione]
const PROPS = [
	["wooden_bookshelf_worn", -2.6, 2.75, 0.0, 180, 2.0, true],
	["painted_wooden_chair_01", 1.7, -0.3, 0.0, -100, 0.95, true],
	["wooden_crate_02", 3.4, 2.5, 0.0, 12, 0.6, true],
	["wooden_lantern_01", -1.0, -0.15, 0.8, 30, 0.4, false],
	["barrel_03", 20.4, -11.3, 0.0, 0, 0, true],
	["barrel_stove", 20.8, -10.1, 0.0, 40, 0, true],
	["metal_jerrycan", 18.0, -10.2, 0.0, 70, 0, true],
	["old_military_crate", 20.2, -12.6, 0.0, -25, 0, true],
	["old_tyre", 17.4, -12.2, 0.0, 15, 0, true],
	["wooden_crate_02", -5.0, 2.6, 0.0, 33, 0.8, true],
	["barrel_03", 5.0, -2.7, 0.0, 0, 0, true],
	["tree_stump_01", -7.5, -7.0, 0.0, 0, 0.7, true],
	["dead_tree_trunk_02", 8.5, -15.0, 0.0, 55, 0, true],
	["root_cluster_01", -13.0, -10.0, 0.0, 0, 0, false],
	["namaqualand_boulder_02", -9.0, -18.0, 0.0, 80, 1.3, true],
	["namaqualand_boulder_05", 12.0, -5.5, 0.0, 10, 1.0, true],
	["rock_07", -14.0, 6.0, 0.0, 140, 1.1, true],
	["tree_stump_01", 9.0, 7.5, 0.0, 90, 0.6, true],
]

func bounds(n: Node, xf: Transform3D, out: Array):
	if n is Node3D:
		xf = xf * n.transform
	if n is MeshInstance3D:
		out.append(xf * n.mesh.get_aabb())
	for c in n.get_children():
		bounds(c, xf, out)

func _initialize():
	var top := Node3D.new()
	top.name = "Props"
	for p in PROPS:
		var model = load("res://assets/models/%s/%s.gltf" % [p[0], p[0]]).instantiate()
		var boxes := []
		bounds(model, Transform3D.IDENTITY, boxes)
		var box: AABB = boxes[0]
		for b in boxes:
			box = box.merge(b)
		var k: float = p[5] / box.size.y if p[5] > 0 else 1.0
		var holder := Node3D.new()
		holder.name = p[0]
		holder.position = Vector3(p[1], p[3], p[2])
		holder.rotation_degrees.y = p[4]
		top.add_child(holder, true)
		holder.owner = top
		holder.add_child(model)
		model.owner = top
		var center := box.get_center()
		model.scale = Vector3.ONE * k
		model.position = -Vector3(center.x, box.position.y, center.z) * k
		if p[6]:
			var body := StaticBody3D.new()
			var shape := CollisionShape3D.new()
			shape.shape = BoxShape3D.new()
			shape.shape.size = box.size * k
			shape.position.y = box.size.y * k / 2
			holder.add_child(body)
			body.owner = top
			body.add_child(shape)
			shape.owner = top
		print(p[0], " ", box.size * k)
	# il tavolo vero sostituisce il piano squadrato (stesse misure)
	var table = load("res://assets/models/wooden_table_02/wooden_table_02.gltf").instantiate()
	var tb := []
	bounds(table, Transform3D.IDENTITY, tb)
	var a: AABB = tb[0]
	for b in tb:
		a = a.merge(b)
	var s := Vector3(2.4, 0.8, 0.9) / a.size
	table.name = "Tavolo"
	table.scale = s
	table.position = Vector3(0, 0, -0.2) - Vector3(a.get_center().x, a.position.y, a.get_center().z) * s
	top.add_child(table)
	table.owner = top
	var ps := PackedScene.new()
	ps.pack(top)
	print("salvato: ", ResourceSaver.save(ps, "res://props.tscn"))
	quit()
