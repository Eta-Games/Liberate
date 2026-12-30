extends "res://station.gd"
# Telefono: chiamate con un giocatore e chiamata di gruppo.

var device: Node3D   # il telefono fisico (telefono.tscn)
var call = null
var group := ""
var title: Label
var status: Label
var view := preload("res://call_view.gd").new()
var note := ""
var note_wait := 0.0
var whisper := AudioStreamPlayer.new()
var actions := HBoxContainer.new()
var contacts: VBoxContainer
var accept: Button
var hang: Button
var mute: Button
var join: Button
var group_mute: Button
var ring_wait := 0.0
var roster := ""

func _init():
	heading = "TELEFONO"
	accent = Color("78e3b2")

func build():
	var line := card()
	title = text(line, "")
	title.add_theme_font_size_override("font_size", 26)
	status = text(line, "")
	status.add_theme_color_override("font_color", UI.DIM)
	line.add_child(view)
	line.add_child(actions)
	accept = button(actions, "[Y] Accetta", command.bind("accept"))
	mute = button(actions, "", command.bind("mute"))
	hang = button(actions, "", command.bind("hang"))
	join = button(box, "Entra nella chiamata di gruppo", command.bind("group"))
	group_mute = button(box, "", command.bind("groupMute"))
	contacts = card("RUBRICA")
	add_child(whisper)
	refresh()

func command(cmd: String):
	net.send({"type": "remote", "cmd": cmd})

func start_call(id: String):
	net.send({"type": "remote", "cmd": "call", "target": id})

func open():
	super()
	refresh()
# allontanarsi vuol dire riagganciare; una chiamata in arrivo continua a squillare
func close():
	super()
	if call != null and not call.incoming:
		command("hang")

func ringing() -> bool:
	return call != null and call.incoming

func set_call(value, group_state: String):
	var was_incoming := ringing()
	call = value
	if call != null:
		note = ""
		note_wait = 0.0
		# senza nessuno alla cornetta una chiamata non può restare aperta
		if not call.incoming and not visible:
			command.call_deferred("hang")
	group = group_state
	if ringing() and not was_incoming:
		ring_wait = 0.0
	refresh()

func update_roster(state: Dictionary):
	var players: Array = state.players.filter(func(p): return int(p.alive) == 1 and p.id != state.me.id)
	var value := JSON.stringify([players.map(func(p): return [p.id, p.name, p.id in net.online]), call != null])
	if value != roster:
		roster = value
		for child in contacts.get_children().slice(1):
			child.queue_free()
		for p in players:
			var b := button(contacts, "Chiama  " + str(p.name), start_call.bind(p.id))
			b.disabled = call != null or not p.id in net.online
	refresh()

func refresh():
	var line: bool = net != null and net.active
	title.text = call.title if call != null else "Linea libera"
	status.text = call.state if call != null else (note if note != "" else ("Nessuna chiamata" if line else "Nessuna linea: [F2] crea una partita"))
	view.state = status.text
	view.visible = call != null
	actions.visible = call != null
	if call != null:
		accept.visible = call.incoming
		mute.visible = not call.incoming
		mute.text = "[M] Riattiva audio" if call.muted else "[M] Muta audio"
		hang.text = "[N] Rifiuta" if call.incoming else "[N] Chiudi"
	join.visible = group == "join"
	group_mute.visible = group != "" and group != "join"
	group_mute.text = group
	contacts.get_parent().visible = line

func on_event(data: Dictionary):
	if data.type == "call_end":
		whisper.stop()
		show_note(str(data.get("reason", "Terminata")))
		return
	var path := "res://server/public" + str(data.get("sound", "/go-to-sleep.wav"))
	whisper.stream = AudioStreamWAV.load_from_file(ProjectSettings.globalize_path(path))
	whisper.play()

func show_note(value: String):
	note = value
	note_wait = 4.0
	refresh()

func _process(delta):
	if note_wait > 0:
		note_wait -= delta
		if note_wait <= 0:
			note = ""
			refresh()
	if device == null:
		return
	# cornetta alzata durante la chiamata, spia e campanello quando squilla
	var up: bool = call != null and not call.incoming
	device.get_node("Cornetta").position = Vector3(-0.22, -0.04, 0.12) if up else Vector3(0, 0.13, 0.11)
	device.get_node("Cornetta").rotation.z = 1.2 if up else 0.0
	var bell: AudioStreamPlayer3D = device.get_node("Squillo")
	var lit := false
	if ringing():
		ring_wait -= delta
		if ring_wait <= 0:
			ring_wait = 2.5
			bell.play()
		lit = int(Time.get_ticks_msec() / 150) % 2 == 0
	elif bell.playing:
		bell.stop()
	device.get_node("Spia").visible = lit
