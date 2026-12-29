extends Node

signal state_changed(state: Dictionary)
signal message(text: String)
signal failed(text: String)
signal gps_reply(data: Dictionary)
signal call_changed(call, group: String)
signal call_event(data: Dictionary)

const SAVE := "user://server.txt"

var base := ""
var token := ""
var socket: WebSocketPeer
var authenticated := false
var active := false
var wait := 0.0
var online: Array = []
var patch = null
var call = null
var group_state := ""
var me := {}
var voice := preload("res://voice.gd").new()

func _ready():
	add_child(voice)
	voice.send_packet = func(data: PackedByteArray):
		if authenticated and socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
			socket.send(data)

func start():
	var args := OS.get_cmdline_user_args()
	if not args.is_empty():
		link(args[0])
	elif FileAccess.file_exists(SAVE):
		link(FileAccess.get_file_as_string(SAVE))

func link(code: String):
	var parts := code.strip_edges().split("#")
	if parts.size() != 2 or not parts[0].begins_with("http"):
		message.emit("Codice non valido")
		return
	base = parts[0].trim_suffix("/")
	token = parts[1]
	FileAccess.open(SAVE, FileAccess.WRITE).store_string(code.strip_edges())
	active = true
	open_socket()

func open_socket():
	call = null
	group_state = ""
	voice.set_live(false)
	if socket:
		socket.close()
	socket = WebSocketPeer.new()
	socket.inbound_buffer_size = 4 * 1024 * 1024
	authenticated = false
	wait = 2.0
	socket.connect_to_url(base.replace("http://", "ws://").replace("https://", "wss://") + "/ws")
	message.emit("Collegamento in corso...")

func _process(delta):
	if not active:
		return
	socket.poll()
	var status := socket.get_ready_state()
	if status == WebSocketPeer.STATE_OPEN:
		if not authenticated:
			authenticated = true
			socket.send_text(JSON.stringify({"token": token, "client": "godot"}))
		while socket.get_available_packet_count() > 0:
			var packet := socket.get_packet()
			if socket.was_string_packet():
				receive(JSON.parse_string(packet.get_string_from_utf8()))
			else:
				voice.receive(packet)
	elif status == WebSocketPeer.STATE_CLOSED:
		if socket.get_close_code() == 1008:
			active = false
			message.emit("Partita scaduta: [F2] per crearne una nuova")
			return
		wait -= delta
		if wait <= 0:
			open_socket()

func receive(data):
	if not data is Dictionary:
		return
	if data.get("type") == "state":
		message.emit("Online - " + str(data.state.game.phase))
		online = data.get("online", [])
		patch = data.get("patch")
		me = data.state.me
		var flow = data.state.get("flow")
		var remote: bool = flow != null and flow.stage == "BRIEFING" and flow.mode == "remote"
		if not remote and group_state != "":
			group_state = ""
			voice.set_live(false)
		elif remote and group_state == "":
			group_state = "join"
		call_changed.emit(call, group_state)
		state_changed.emit(data.state)
	elif data.get("type") == "error":
		message.emit(str(data.error))
		failed.emit(str(data.error))
	else:
		handle_call(data)

func new_key() -> String:
	return "godot-%d-%d" % [Time.get_ticks_usec(), randi()]

func handle_call(data: Dictionary):
	var type := str(data.get("type"))
	if type == "gps_reply":
		gps_reply.emit(data)
		return
	var id := str(data.get("id", ""))
	var mine: bool = call != null and call.id == id
	if type == "call_resume" and not mine:
		send({"type": "call_end", "id": id})
		return
	if type in ["call_whisper", "call_end"] and mine:
		call_event.emit(data)
	if type == "call_incoming":
		call = {"id": id, "title": str(data.get("fromName", "Giocatore")) + " ti sta chiamando", "state": "Chiamata in arrivo", "incoming": true, "muted": false}
	elif type == "call_ringing":
		call = {"id": id, "title": "Chiamata", "state": "Squilla", "incoming": false, "muted": false}
	elif type in ["call_accepted", "call_connected"] and mine:
		call.state = "Voce connessa"
		call.incoming = false
		voice.set_live(true)
	elif type == "call_glitch" and mine:
		call.state = "Segnale perso"
		voice.muted = true
	elif type == "call_restore" and mine:
		call.state = "Voce connessa"
		voice.muted = call.muted
	elif type == "call_end" and mine:
		call = null
		voice.set_live(false)
	else:
		return
	call_changed.emit(call, group_state)

# Comandi del telefono in gioco.
func command(data: Dictionary):
	var id: String = call.id if call else ""
	match data.cmd:
		"call": send({"type": "call_start", "target": data.target})
		"accept": send({"type": "call_accept", "id": id})
		"hang":
			send({"type": "call_end", "id": id})
			call = null
			voice.set_live(false)
		"mute":
			call.muted = not call.muted
			voice.muted = call.muted
		"patch": send({"type": "call_patch", "a": data.a, "b": data.b})
		"unpatch": send({"type": "call_end", "id": data.target})
		"group":
			send({"type": "group_join"})
			voice.set_live(true)
			group_state = "Muta microfono"
		"groupMute":
			voice.muted = not voice.muted
			group_state = "Riattiva microfono" if voice.muted else "Muta microfono"
	call_changed.emit(call, group_state)

func send(data: Dictionary):
	if data.type == "remote":
		command(data)
		return
	if authenticated and socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		socket.send_text(JSON.stringify(data))

func act(action: String, payload: Dictionary):
	send({"type": "action", "action": action, "key": new_key(), "payload": payload})

func fetch(path: String, method := HTTPClient.METHOD_GET, body := "") -> Array:
	var request := HTTPRequest.new()
	request.timeout = 8.0
	add_child(request)
	var headers := ["Authorization: Bearer " + token, "Content-Type: application/json"]
	if request.request(base + path, headers, method, body) != OK:
		request.queue_free()
		return [0, PackedByteArray()]
	var result: Array = await request.request_completed
	request.queue_free()
	return [result[1], result[3]]

func send_photo(image: Image):
	var data := "data:image/jpeg;base64," + Marshalls.raw_to_base64(image.save_jpg_to_buffer(0.85))
	var result := await fetch("/photos", HTTPClient.METHOD_POST, JSON.stringify({"key": new_key(), "data": data}))
	if result[0] != 201:
		var error = JSON.parse_string(result[1].get_string_from_utf8())
		message.emit(str(error.error) if error is Dictionary else "Foto non inviata")

func photo(id: String) -> Texture2D:
	var result := await fetch("/photos/" + id + "?jpg=1")
	var image := Image.new()
	if result[0] != 200 or image.load_jpg_from_buffer(result[1]) != OK:
		return null
	return ImageTexture.create_from_image(image)
