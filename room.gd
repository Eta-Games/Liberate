extends Node3D
# Pre-lobby percorribile: WASD, mouse, E davanti a terminale, tabellone o mappa.
signal used(page: String)
var active := false
var busy := false
var previous: Camera3D
@onready var player: CharacterBody3D = $Player
@onready var camera: Camera3D = $Player/Camera
@onready var people: Node3D = $Persone
@onready var tip: Label = $Hud/Tip

func _ready():
	enter(false)

func enter(value: bool):
	active = value
	visible = value
	$Hud.visible = value
	if value:
		if get_viewport().get_camera_3d() != camera:
			previous = get_viewport().get_camera_3d()
		camera.make_current()
	elif previous:
		previous.make_current()

func target() -> String:
	var forward := -camera.global_basis.z
	for node in get_tree().get_nodes_in_group("stazione"):
		var to: Vector3 = node.global_position - player.global_position
		to.y = 0
		if to.length() < 2.0 and Vector3(forward.x, 0, forward.z).normalized().dot(to.normalized()) > 0.6:
			return node.get_meta("page")
	return ""

func _physics_process(_delta):
	if not active:
		return
	var move := Vector2.ZERO
	if not busy:
		move.x = float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
		move.y = float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
	var direction := player.global_basis * Vector3(move.x, 0, move.y).normalized()
	player.velocity = direction * (5.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 3.0)
	player.move_and_slide()
	var page := target()
	var names := {"Panoramica": "aprire il terminale", "Impostazioni": "cambiare le impostazioni", "Posizione": "aprire la mappa", "Mostri": "guardare i mostri"}
	tip.text = "" if busy else ("[E] per " + names[page] if page else "WASD per muoverti")

func _unhandled_input(event):
	if not active or busy:
		return
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		player.rotate_y(-event.relative.x * 0.0025)
		camera.rotation.x = clampf(camera.rotation.x - event.relative.y * 0.0025, -1.3, 1.3)
	elif event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_E and target():
		used.emit(target())
		get_viewport().set_input_as_handled()
	elif event is InputEventMouseButton and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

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
		figure.position = Vector3((i % 6) * 0.9 - 2.25, 0.75, -3.6 + int(i / 6) * 0.8)
		var tag := Label3D.new()
		tag.text = str(list[i].name)
		tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		tag.font_size = 56
		tag.position.y = 1.0
		figure.add_child(tag)
		people.add_child(figure)
