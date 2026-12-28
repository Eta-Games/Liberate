extends Node3D

const TABLES := {
	"regia": "table_long",
	"porta": "table_medium",
	"radar": "table_medium",
	"telefono": "table_medium",
	"archivio": "table_long",
	"magazzino": "table_medium",
}
const PROPS := [
	["shelf_B_large_decorated", Vector3(12.3, 0, -8), -90],
	["shelf_B_large_decorated", Vector3(12.3, 0, -4), -90],
	["cabinet_medium_decorated", Vector3(8, 0, -10.2), 0],
	["cabinet_medium_decorated", Vector3(-12.2, 0, -5), 90],
	["shelf_B_large_decorated", Vector3(-12.3, 0, -8), 90],
	["cabinet_medium_decorated", Vector3(-12.2, 0, 7), 90],
	["crates_stacked", Vector3(11.5, 0, 9.5), 10],
	["box_stacked", Vector3(12, 0, 6), -20],
	["barrel_large", Vector3(8, 0, 10), 0],
	["box_large", Vector3(7, 0, 1.5), 30],
	["barrel_small_stack", Vector3(-12, 0, 10), 45],
	["trunk_medium_A", Vector3(-8, 0, 10.2), 0],
	["barrel_large", Vector3(-12, 0, -1.5), 0],
	["box_large", Vector3(-3, 0, 10), 15],
	["barrel_large", Vector3(3.5, 0, 10), 0],
	["crates_stacked", Vector3(-4.8, 0, -10), -10],
]
const SCREENS := ["regia", "radar", "archivio"]

func build(places):
	for id in places:
		var at: Vector3 = places[id][1]
		var table := place(TABLES[id], at, 0)
		var top := bounds(table).end.y
		place("chair", at + Vector3(1.6, 0, 0.3), -100)
		place("candle_triple", at + Vector3(-0.7, top, 0), 0, false)
		if id in SCREENS:
			screen(at + Vector3(0.2, top, -0.2))
		if id == "porta":
			place("key", at + Vector3(0.4, top, 0.2), 30, false)
	for prop in PROPS:
		place(prop[0], prop[1], prop[2])
	door(Vector3(0, 0, 10.7))
	for x in [-9.5, 0, 9.5]:
		for z in [-5.5, 5.5]:
			tube(Vector3(x, 2.95, z))

func place(id: String, at: Vector3, angle: float, solid := true) -> Node3D:
	var path := "res://assets/models/%s.glb" % id
	if not ResourceLoader.exists(path):
		path = "res://assets/models/%s.gltf" % id
	var model: Node3D = load(path).instantiate()
	model.position = at
	model.rotation_degrees.y = angle
	add_child(model)
	if solid:
		var area := bounds(model)
		var body := StaticBody3D.new()
		var shape := CollisionShape3D.new()
		shape.shape = BoxShape3D.new()
		shape.shape.size = area.size
		body.position = area.get_center()
		body.add_child(shape)
		add_child(body)
	return model

func bounds(model: Node3D) -> AABB:
	var total := AABB()
	var first := true
	for mesh in model.find_children("*", "MeshInstance3D", true, false):
		var area: AABB = mesh.global_transform * mesh.get_aabb()
		total = area if first else total.merge(area)
		first = false
	return total

func box(at: Vector3, size: Vector3, color: Color, glow := 0.0):
	var mesh := MeshInstance3D.new()
	mesh.mesh = BoxMesh.new()
	mesh.mesh.size = size
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	if glow > 0:
		material.emission_enabled = true
		material.emission = color
		material.emission_energy_multiplier = glow
	mesh.material_override = material
	mesh.position = at
	add_child(mesh)

func screen(at: Vector3):
	box(at + Vector3(0, 0.05, 0), Vector3(0.3, 0.1, 0.2), Color(0.05, 0.05, 0.05))
	box(at + Vector3(0, 0.42, 0), Vector3(0.9, 0.65, 0.1), Color(0.05, 0.05, 0.05))
	box(at + Vector3(0, 0.42, 0.055), Vector3(0.8, 0.55, 0.01), Color(0.1, 0.55, 0.25), 0.8)

func door(at: Vector3):
	box(at + Vector3(0, 1.25, 0), Vector3(2.4, 2.5, 0.15), Color(0.09, 0.08, 0.07))
	box(at + Vector3(0, 1.25, -0.09), Vector3(0.06, 2.5, 0.03), Color.BLACK)
	box(at + Vector3(0.3, 1.2, -0.12), Vector3(0.08, 0.3, 0.08), Color(0.5, 0.45, 0.3))
	box(at + Vector3(0, 2.7, -0.1), Vector3(0.5, 0.15, 0.08), Color(0.8, 0.05, 0.02), 2.0)

func tube(at: Vector3):
	box(at, Vector3(1.6, 0.08, 0.25), Color(0.75, 0.8, 0.7), 1.2)
	var light := OmniLight3D.new()
	light.position = at + Vector3(0, -0.3, 0)
	light.light_color = Color(0.7, 0.75, 0.65)
	light.light_energy = 0.6
	light.omni_range = 6
	add_child(light)
