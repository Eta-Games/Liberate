extends Node3D
# La stanza della pre-lobby: chi si collega compare in piedi attorno al tavolo.
var camera := Camera3D.new()
var people := Node3D.new()
var previous: Camera3D

func _ready():
	position = Vector3(0, -100, 0)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("08070a")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("3a2a30")
	camera.environment = env
	camera.position = Vector3(0, 2.3, 4.6)
	camera.rotation_degrees.x = -14
	camera.h_offset = -1.8
	add_child(camera)
	var wood := Color("3b2a20")
	var wall := Color("2a2226")
	block(Vector3(9, 0.2, 9), Vector3(0, -0.1, 0), wood)
	block(Vector3(9, 4, 0.2), Vector3(0, 2, -4), wall)
	block(Vector3(0.2, 4, 9), Vector3(-4.5, 2, 0), wall)
	block(Vector3(0.2, 4, 9), Vector3(4.5, 2, 0), wall)
	block(Vector3(2.2, 0.1, 1.2), Vector3(0, 0.8, -0.6), wood)
	for x in [-1.0, 1.0]:
		block(Vector3(0.1, 0.8, 1.0), Vector3(x, 0.4, -0.6), wood)
	var sign := Label3D.new()
	sign.text = "LIBERATE"
	sign.font = load("res://assets/ui/vt323.ttf")
	sign.font_size = 160
	sign.modulate = Color("ff2b4e")
	sign.position = Vector3(0, 2.7, -3.85)
	add_child(sign)
	for item in [[Vector3(0, 3, -0.5), Color("ffd2a0"), 2.5], [Vector3(-3.5, 2, -3), Color("ff2b4e"), 1.2], [Vector3(3.5, 2, -3), Color("27e0d6"), 1.2]]:
		var light := OmniLight3D.new()
		light.position = item[0]
		light.light_color = item[1]
		light.light_energy = item[2]
		light.omni_range = 8
		light.shadow_enabled = true
		add_child(light)
	add_child(people)

func block(size: Vector3, at: Vector3, color: Color):
	var mesh := MeshInstance3D.new()
	var shape := BoxMesh.new()
	shape.size = size
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 0.9
	shape.material = material
	mesh.mesh = shape
	mesh.position = at
	add_child(mesh)

func set_people(list: Array):
	for child in people.get_children():
		child.queue_free()
	for i in list.size():
		var figure := MeshInstance3D.new()
		var body := CapsuleMesh.new()
		body.radius = 0.22
		body.height = 1.5
		var material := StandardMaterial3D.new()
		material.albedo_color = Color("27e0d6") if list[i].online else Color("555055")
		body.material = material
		figure.mesh = body
		# due file da quattro dietro al tavolo
		figure.position = Vector3((i % 4) * 0.9 - 1.35, 0.75, -1.8 - int(i / 4) * 0.9)
		var tag := Label3D.new()
		tag.text = str(list[i].name)
		tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		tag.font_size = 56
		tag.position.y = 1.0 + int(i / 4) * 0.3
		figure.add_child(tag)
		people.add_child(figure)

func enter(value: bool):
	visible = value
	if value:
		if get_viewport().get_camera_3d() != camera:
			previous = get_viewport().get_camera_3d()
		camera.make_current()
	elif previous:
		previous.make_current()
