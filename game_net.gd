extends "res://game.gd"

var net := preload("res://net.gd").new()
var link_box := LineEdit.new()
var phone := preload("res://phone.gd").new()
var notice := Label.new()

func _init():
	board = preload("res://board_net.gd").new()

func _ready():
	super()
	add_child(net)
	board.net = net
	phone.net = net
	add_child(phone)
	net.call_changed.connect(phone.set_call)
	phone.toggled.connect(func(): free_mouse(phone.expanded or board.visible or notebook.visible or watching))
	net.state_changed.connect(on_state)
	net.message.connect(func(text: String): link_box.placeholder_text = text; notice.text = text)
	build_link_ui()
	net.start()

func build_link_ui():
	var layer := CanvasLayer.new()
	layer.layer = 4
	add_child(layer)
	notice.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	notice.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	notice.offset_right = -24
	notice.offset_top = 16
	notice.text = "[F1] collega al server"
	layer.add_child(notice)
	link_box.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	link_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	link_box.offset_top = 80
	link_box.custom_minimum_size.x = 800
	link_box.placeholder_text = "Incolla il codice Godot copiato dalla console web e premi Invio"
	link_box.secret = true
	link_box.text_submitted.connect(func(text: String):
		net.link(text)
		toggle_link())
	link_box.hide()
	layer.add_child(link_box)

func toggle_link():
	link_box.visible = not link_box.visible
	if link_box.visible:
		link_box.clear()
		link_box.grab_focus()
	free_mouse(link_box.visible or board.visible or notebook.visible or watching)

func on_state(state: Dictionary):
	board.apply(state)
	phone.update_roster(state)
	var phase: String = state.game.phase
	var ending := phase.begins_with("GAME_OVER") or phase == "VICTORY_TEAM"
	if ending and not over:
		over = true
		set_watching(false)
		if board.visible:
			close_board()
		notebook.hide()
		center.text = "La squadra ha vinto" if phase == "VICTORY_TEAM" else "Partita persa"
	elif not ending and over and net.active:
		over = false
		center.text = ""

func take_photo():
	if not net.active:
		super()
		return
	shooting = true
	hud.hide()
	tip.hide()
	notice.hide()
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	hud.show()
	tip.show()
	notice.show()
	shooting = false
	if image:
		image.resize(640, 360)
		net.send_photo(image)
		sounds.click.play()

func _input(event):
	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_F1 or (link_box.visible and event.physical_keycode == KEY_ESCAPE):
			toggle_link()
			get_viewport().set_input_as_handled()
			return
	if not link_box.visible and not phone_key(event):
		super(event)

func phone_key(event: InputEvent) -> bool:
	if not (net.active and event is InputEventKey and event.pressed and not event.echo):
		return false
	if get_viewport().gui_get_focus_owner() is LineEdit:
		return false
	var key: int = event.physical_keycode
	if key == KEY_V:
		phone.toggle()
	elif phone.call == null:
		return false
	elif key == KEY_Y and phone.call.incoming:
		phone.command("accept")
	elif key == KEY_N:
		phone.command("hang")
	elif key == KEY_M and not phone.call.incoming:
		phone.command("mute")
	else:
		return false
	get_viewport().set_input_as_handled()
	return true

func _unhandled_input(event):
	if link_box.visible:
		return
	if net.active and over and event is InputEventKey and event.physical_keycode == KEY_R:
		return
	super(event)

func _physics_process(delta):
	if not link_box.visible:
		super(delta)

func _process(delta):
	if net.active:
		time = minf(time, HOUR * 6 - delta - 0.01)
	super(delta)
