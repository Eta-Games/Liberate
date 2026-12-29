extends Node

const PID_FILE := "user://funnel.pid"

var lobby: Node
var alert := Label.new()
var busy := false
var restarts := 0
var freed := false
var offline := 0

func _ready():
	lobby = get_parent()
	OS.set_environment("PARENT_PID", str(OS.get_process_id()))
	OS.set_environment("FUNNEL_PID_FILE", ProjectSettings.globalize_path(PID_FILE))
	save_funnel_pid()
	build_alert()
	lobby.net.failed.connect(show_alert)
	var timer := Timer.new()
	timer.wait_time = 5.0
	timer.autostart = true
	timer.timeout.connect(watch)
	add_child(timer)

func _exit_tree():
	DirAccess.remove_absolute(PID_FILE)

func build_alert():
	var layer := CanvasLayer.new()
	layer.layer = 10
	add_child(layer)
	alert.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	alert.grow_vertical = Control.GROW_DIRECTION_BEGIN
	alert.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	alert.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	alert.add_theme_color_override("font_color", Color("ff5468"))
	alert.add_theme_color_override("font_outline_color", Color.BLACK)
	alert.add_theme_constant_override("outline_size", 6)
	layer.add_child(alert)

func show_alert(text: String):
	alert.text = text
	await get_tree().create_timer(6.0).timeout
	if alert.text == text:
		alert.text = ""

func save_funnel_pid():
	var file := FileAccess.open(PID_FILE, FileAccess.WRITE)
	if file:
		file.store_string(str(lobby.funnel_pid))

func watch():
	save_funnel_pid()
	if busy or not lobby.net.active:
		return
	busy = true
	watch_link()
	if lobby.net.base.begins_with("http://127.0.0.1"):
		await watch_server()
		await watch_funnel()
	save_funnel_pid()
	busy = false

func watch_link():
	offline = 0 if lobby.net.authenticated else offline + 1
	if offline >= 2:
		show_alert("Collegamento con il server perso, riprovo...")

func watch_server():
	if (await lobby.net.fetch("/session"))[0] != 0:
		return
	show_alert("Il server si è fermato, lo riavvio...")
	await lobby.ensure_server()

func watch_funnel():
	if lobby.problem.text.contains("listener already exists") and not freed:
		freed = true
		free_port()
		await lobby.start_funnel()
	elif lobby.funnel_state.text != "" and lobby.funnel_pid > 0 and not OS.is_process_running(lobby.funnel_pid) and restarts < 3:
		restarts += 1
		await lobby.start_funnel()
	elif lobby.funnel_pid > 0 and OS.is_process_running(lobby.funnel_pid):
		restarts = 0

func free_port():
	var output: Array = []
	if OS.get_name() == "Windows":
		OS.execute("taskkill", ["/F", "/IM", "tailscale.exe"], output)
	else:
		OS.execute("pkill", ["-x", "tailscale"], output)
	OS.execute("tailscale", ["serve", "reset"], output)
	lobby.funnel_pid = -1
