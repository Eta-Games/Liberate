extends Node

signal changed
signal message(text)

var server := "http://127.0.0.1:3000"
var token := ""
var state := {}
var online := []
var links := []
var socket: WebSocketPeer
var authed := false
var retry := 0.0
var seen := {}
var signs := []
var loading_signs := false

func _ready():
	var config := ConfigFile.new()
	if config.load("user://session.cfg") == OK:
		server = config.get_value("session", "server", server)
		token = config.get_value("session", "token", "")

func save():
	var config := ConfigFile.new()
	config.set_value("session", "server", server)
	config.set_value("session", "token", token)
	config.save("user://session.cfg")

func request(path, method := HTTPClient.METHOD_GET, body := ""):
	var http := HTTPRequest.new()
	add_child(http)
	var headers := ["Content-Type: application/json", "Authorization: Bearer " + token]
	if http.request(server + path, headers, method, body) != OK:
		http.queue_free()
		return [0, PackedByteArray()]
	var result = await http.request_completed
	http.queue_free()
	return [result[1], result[3]]

func create_lobby():
	var result = await request("/rooms", HTTPClient.METHOD_POST, "{}")
	if result[0] != 201:
		message.emit("Server non raggiungibile")
		return
	token = JSON.parse_string(result[1].get_string_from_utf8()).token
	state = {}
	links = []
	socket = null
	save()

func load_links():
	var result = await request("/invite")
	if result[0] != 200:
		return
	var data = JSON.parse_string(result[1].get_string_from_utf8())
	var bases := []
	if data.publicBase:
		bases.append(data.publicBase.trim_suffix("/"))
	else:
		var port := server.get_slice(":", 2)
		for address in data.addresses:
			bases.append("http://%s:%s" % [address, port if port else "3000"])
	links = bases.map(func(base): return base + "/join/" + data.invite)
	changed.emit()

func load_signs():
	loading_signs = true
	var result = await request("/signs.js")
	signs = RegEx.create_from_string("\\{id:'(\\w+)',label:'([^']+)'\\}").search_all(result[1].get_string_from_utf8())
	loading_signs = false

func photo(id):
	var result = await request("/photos/" + id)
	if result[0] != 200:
		return null
	var found := RegEx.create_from_string("data:image/(\\w+);base64,([A-Za-z0-9+/=]+)").search(result[1].get_string_from_utf8())
	if not found:
		return null
	var bytes := Marshalls.base64_to_raw(found.get_string(2))
	var image := Image.new()
	match found.get_string(1):
		"png": image.load_png_from_buffer(bytes)
		"webp": image.load_webp_from_buffer(bytes)
		_: image.load_jpg_from_buffer(bytes)
	return ImageTexture.create_from_image(image)

func send(data):
	if socket and socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		socket.send_text(JSON.stringify(data))

func action(type, payload := {}):
	var key := "%s-%s" % [Time.get_unix_time_from_system(), randi()]
	send({"type": "action", "action": type, "key": key, "payload": payload})

func _process(delta):
	if token == "":
		return
	if socket == null:
		retry -= delta
		if retry > 0:
			return
		retry = 1.0
		authed = false
		socket = WebSocketPeer.new()
		socket.inbound_buffer_size = 4 * 1024 * 1024
		socket.connect_to_url(server.replace("http", "ws") + "/ws")
	socket.poll()
	var status := socket.get_ready_state()
	if status == WebSocketPeer.STATE_OPEN:
		if not authed:
			authed = true
			send({"token": token})
		while socket.get_available_packet_count() > 0:
			receive(JSON.parse_string(socket.get_packet().get_string_from_utf8()))
	elif status == WebSocketPeer.STATE_CLOSED:
		if socket.get_close_reason() == "unauthorized":
			token = ""
			state = {}
			save()
			changed.emit()
		socket = null

func receive(data):
	match data.type:
		"state":
			state = data.state
			online = data.online
			if signs.is_empty() and not loading_signs:
				load_signs()
			for notice in state.get("notices", []):
				if not seen.has(notice.id):
					seen[notice.id] = true
					message.emit(notice.text)
			changed.emit()
		"error":
			message.emit(data.error)
		"notice":
			if data.signal == "BRIEFING_REQUEST":
				message.emit(data.fromName + " chiede un briefing")
		"call_incoming":
			send({"type": "call_end", "id": data.id})
			message.emit("Chiamata rifiutata: la voce non è supportata qui")
