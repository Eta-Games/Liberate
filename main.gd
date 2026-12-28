extends Node3D

const Net := preload("res://net.gd")
const Stations := preload("res://stations.gd")
const Decor := preload("res://decor.gd")
const PLACES := {
	"regia": ["REGIA", Vector3(0, 0, -8)],
	"porta": ["PORTA", Vector3(0, 0, 8)],
	"radar": ["RADAR", Vector3(-10, 0, -5)],
	"telefono": ["TELEFONO", Vector3(-10, 0, 5)],
	"archivio": ["ARCHIVIO", Vector3(10, 0, -5)],
	"magazzino": ["MAGAZZINO", Vector3(10, 0, 5)],
}

var net := Net.new()
var stations := Stations.new()
var player := CharacterBody3D.new()
var camera := Camera3D.new()
var lamps := {}
var panel := PanelContainer.new()
var box := VBoxContainer.new()
var hud := Label.new()
var toast := Label.new()
var current := ""
var shown := ""
var toast_time := 0.0

func _ready():
	add_child(net)
	stations.net = net
	add_child(stations)
	net.message.connect(notify)
	build_world()
	build_ui()

func surface(texture: String, tint: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_texture = load("res://assets/textures/%s.jpg" % texture)
	material.albedo_color = tint
	material.normal_enabled = true
	material.normal_texture = load("res://assets/textures/%s_n.jpg" % texture)
	material.uv1_triplanar = true
	material.uv1_world_triplanar = true
	material.uv1_scale = Vector3.ONE / 3.0
	return material

func block(at: Vector3, size: Vector3, material: Material):
	var body := StaticBody3D.new()
	var mesh := MeshInstance3D.new()
	mesh.mesh = BoxMesh.new()
	mesh.mesh.size = size
	mesh.material_override = material
	var shape := CollisionShape3D.new()
	shape.shape = BoxShape3D.new()
	shape.shape.size = size
	body.add_child(mesh)
	body.add_child(shape)
	body.position = at
	add_child(body)

func build_world():
	var environment := WorldEnvironment.new()
	environment.environment = Environment.new()
	environment.environment.background_mode = Environment.BG_COLOR
	environment.environment.background_color = Color.BLACK
	environment.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.environment.ambient_light_color = Color(0.3, 0.32, 0.36)
	environment.environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	environment.environment.glow_enabled = true
	environment.environment.fog_enabled = true
	environment.environment.fog_light_color = Color.BLACK
	environment.environment.fog_density = 0.025
	add_child(environment)
	var wall := surface("wall", Color(0.8, 0.78, 0.72))
	block(Vector3(0, -0.5, 0), Vector3(26, 1, 22), surface("floor", Color(0.75, 0.72, 0.68)))
	block(Vector3(0, 3.5, 0), Vector3(26, 1, 22), surface("ceiling", Color(0.45, 0.42, 0.4)))
	for side in [-1, 1]:
		block(Vector3(13 * side, 1.5, 0), Vector3(0.5, 3, 22), wall)
		block(Vector3(0, 1.5, 11 * side), Vector3(26, 3, 0.5), wall)
		block(Vector3(6 * side, 1.5, -7), Vector3(0.5, 3, 8), wall)
		block(Vector3(6 * side, 1.5, 7), Vector3(0.5, 3, 8), wall)
		block(Vector3(10 * side, 1.5, 0), Vector3(6, 3, 0.5), wall)
	var decor := Decor.new()
	add_child(decor)
	decor.build(PLACES)
	for id in PLACES:
		var at: Vector3 = PLACES[id][1]
		var label := Label3D.new()
		label.text = PLACES[id][0]
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.font_size = 48
		label.outline_size = 12
		label.position = at + Vector3(0, 1.9, 0)
		add_child(label)
		var lamp := OmniLight3D.new()
		lamp.position = at + Vector3(0, 2.4, 0)
		lamp.omni_range = 7
		lamp.shadow_enabled = true
		add_child(lamp)
		lamps[id] = lamp
	var shape := CollisionShape3D.new()
	shape.shape = CapsuleShape3D.new()
	shape.shape.radius = 0.4
	shape.shape.height = 1.8
	shape.position.y = 0.9
	camera.position.y = 1.6
	camera.fov = 75
	player.add_child(shape)
	player.add_child(camera)
	add_child(player)

func build_ui():
	var layer := CanvasLayer.new()
	add_child(layer)
	hud.position = Vector2(20, 15)
	layer.add_child(hud)
	toast.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	toast.offset_top = -50
	toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	layer.add_child(toast)
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.offset_left = 240
	panel.offset_right = -240
	panel.offset_top = 70
	panel.offset_bottom = -70
	panel.hide()
	var scroll := ScrollContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)
	panel.add_child(scroll)
	layer.add_child(panel)

func nearest() -> String:
	for id in PLACES:
		if player.position.distance_to(PLACES[id][1]) < 2.5:
			return id
	return ""

func open(id):
	current = id
	shown = ""
	panel.visible = id != ""
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if id else Input.MOUSE_MODE_CAPTURED

func refresh():
	var list: Array = stations.content(current)
	var signature := str(list.map(func(item): return item if item[0] == "image" else item.slice(0, 2)))
	for item in box.get_children():
		if item.get_script():
			item.state = net.state
			item.queue_redraw()
	if signature == shown:
		return
	shown = signature
	for child in box.get_children():
		box.remove_child(child)
		child.queue_free()
	for item in list:
		var node: Control
		match item[0]:
			"text":
				node = Label.new()
				node.text = item[1]
				node.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			"button":
				node = Button.new()
				node.text = item[1]
				node.pressed.connect(item[2])
			"input":
				node = LineEdit.new()
				node.placeholder_text = item[2]
				node.text = stations.inputs.get(item[1], "")
				node.text_changed.connect(func(text): stations.inputs[item[1]] = text)
			"image":
				node = TextureRect.new()
				node.texture = item[1]
				node.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
				node.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
				node.custom_minimum_size = Vector2(0, 360)
			"radar":
				node = Stations.Radar.new()
				node.state = net.state
		box.add_child(node)

func notify(text):
	toast.text = text
	toast_time = 4.0

func _unhandled_input(event):
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		player.rotate_y(-event.relative.x * 0.003)
		camera.rotation.x = clamp(camera.rotation.x - event.relative.y * 0.003, -1.4, 1.4)
	elif event is InputEventMouseButton and event.pressed and current == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _input(event):
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ESCAPE:
			if current:
				open("")
			else:
				Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		elif event.keycode == KEY_E and current == "" and nearest():
			open(nearest())
			get_viewport().set_input_as_handled()

func _physics_process(_delta):
	var move := Vector2.ZERO
	if current == "":
		move.x = float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
		move.y = float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
	var speed := 6.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 3.5
	player.velocity = player.basis * Vector3(move.x, 0, move.y).normalized() * speed
	player.move_and_slide()

func _process(delta):
	var blink := int(Time.get_ticks_msec() / 400) % 2 == 0
	var alerts := []
	for id in lamps:
		var alert: bool = not net.state.is_empty() and stations.alarm(id)
		if alert:
			alerts.append(PLACES[id][0])
		lamps[id].light_color = Color.RED if alert else Color(1, 0.8, 0.55)
		lamps[id].light_energy = (2.5 if blink else 0.2) if alert else (0.2 if randf() < 0.01 else 1.0)
	var flow := stations.flow()
	var text := "Atto %d - %s - %ds - prop %d/%d\n" % [flow.act, flow.stage, flow.left, flow.props.done, flow.props.total] if flow else ""
	if alerts:
		text += "ALLARME: " + ", ".join(alerts) + "\n"
	if current == "" and nearest():
		text += "[E] " + PLACES[nearest()][0]
	elif current:
		text += "[ESC] chiudi"
		refresh()
	elif net.token == "":
		text += "WASD muovi - mouse guarda - vai in REGIA e premi E"
	hud.text = text
	toast_time -= delta
	toast.visible = toast_time > 0
