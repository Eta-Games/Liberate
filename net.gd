extends Node

signal state_changed(state: Dictionary)
signal message(text: String)
signal call_changed(call, group: String)

const SAVE := "user://server.txt"

var base := ""
var token := ""
var socket: WebSocketPeer
var authenticated := false
var active := false
var wait := 0.0
var online: Array = []
var patch = null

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
			receive(JSON.parse_string(socket.get_packet().get_string_from_utf8()))
	elif status == WebSocketPeer.STATE_CLOSED:
		if socket.get_close_code() == 1008:
			active = false
			message.emit("Codice scaduto: [F1] per incollarne uno nuovo")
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
		state_changed.emit(data.state)
	elif data.get("type") == "call_status":
		call_changed.emit(data.get("call"), str(data.get("group", "")))
	elif data.get("type") == "error":
		message.emit(str(data.error))

func new_key() -> String:
	return "godot-%d-%d" % [Time.get_ticks_usec(), randi()]

func send(data: Dictionary):
	if authenticated and socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		socket.send_text(JSON.stringify(data))

func act(action: String, payload: Dictionary):
	send({"type": "action", "action": action, "key": new_key(), "payload": payload})

func fetch(path: String, method := HTTPClient.METHOD_GET, body := "") -> Array:
	var request := HTTPRequest.new()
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
