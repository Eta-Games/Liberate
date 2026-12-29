extends "res://game.gd"

var net := preload("res://net.gd").new()
var lobby := preload("res://lobby.gd").new()
var phone := preload("res://phone.gd").new()
var notice := Label.new()
var reset := preload("res://reset_button.gd").new()

func _init():
	board = preload("res://board_net.gd").new()

func _ready():
	super()
	add_child(net)
	add_child(reset)
	reset.pressed.connect(new_game)
	board.net = net
	phone.net = net
	add_child(phone)
	net.call_changed.connect(phone.set_call)
	net.call_event.connect(phone.on_event)
	net.failed.connect(phone.show_note)
	phone.toggled.connect(func(): free_mouse(phone.expanded or lobby.panel.visible or board.visible or tower_map.visible or notebook.visible or watching))
	net.state_changed.connect(on_state)
	net.message.connect(func(text: String): notice.text = text + "   [F2] partita   [G] mappa"; lobby.info.text = text)
	net.failed.connect(lobby.show_problem)
	build_ui_online()
	if await lobby.ensure_server():
		net.start()
		resume_funnel()

func resume_funnel():
	if net.active:
		lobby.start_funnel()

func build_ui_online():
	var layer := CanvasLayer.new()
	layer.layer = 4
	add_child(layer)
	notice.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	notice.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	notice.offset_right = -24
	notice.offset_top = 16
	notice.text = "[F2] partita   [G] mappa"
	layer.add_child(notice)
	lobby.net = net
	add_child(lobby)
	lobby.toggled.connect(func():
		hud.visible = not lobby.busy()
		tip.visible = hud.visible
		free_mouse(lobby.panel.visible or (not lobby.room.active and (board.visible or tower_map.visible or notebook.visible or watching))))

func on_state(state: Dictionary):
	lobby.apply(state)
	board.apply(state)
	tower_map.apply(state, net.online)
	phone.update_roster(state)
	show_reset(state.game.phase)
	var phase: String = state.game.phase
	atmo.moment = moment_of(phase, state.get("flow"))
	var ending := phase.begins_with("GAME_OVER") or phase == "VICTORY_TEAM"
	if ending and not over:
		over = true
		set_watching(false)
		if board.visible:
			close_board()
		notebook.hide()
		if tower_map.visible:
			close_map()
		center.text = "La squadra ha vinto" if phase == "VICTORY_TEAM" else "Partita persa"
	elif not ending and over and net.active:
		over = false
		center.text = ""

func moment_of(phase: String, flow) -> int:
	if phase == "LOBBY":
		return 0
	if phase == "ACT1":
		return 1
	if phase == "ACT2":
		return 2
	if phase == "ACT3":
		return 3 if flow == null or flow.stage == "SEARCH" else 4
	return 4

# online comanda il server
func update_moment():
	if not net.active:
		super()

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
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_F2:
		lobby.toggle()
		get_viewport().set_input_as_handled()
		return
	if lobby.panel.visible and event is InputEventKey and event.pressed and event.physical_keycode == KEY_ESCAPE:
		lobby.toggle()
		get_viewport().set_input_as_handled()
		return
	if phone_key(event):
		return
	if net.active and event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_G \
			and not get_viewport().gui_get_focus_owner() is LineEdit:
		lobby.toggle_map()
		get_viewport().set_input_as_handled()
		return
	if not lobby.busy():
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
	if lobby.busy():
		return
	if net.active and over and event is InputEventKey and event.physical_keycode == KEY_R:
		if event.pressed and not event.echo:
			reset.press()
		return
	super(event)

func _physics_process(delta):
	if not lobby.busy():
		super(delta)

func _process(delta):
	# in pre-lobby l’orologio della notte sta fermo
	if lobby.busy() and not net.active:
		return
	if net.active:
		time = minf(time, HOUR * 6 - delta - 0.01)
	super(delta)

func show_reset(phase: String):
	var ending := phase.begins_with("GAME_OVER") or phase == "VICTORY_TEAM"
	if ending and not reset.visible:
		free_mouse(true)
	reset.set_shown(ending)

func new_game():
	await lobby.create()
	reset.button.disabled = false
