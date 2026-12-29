extends VBoxContainer

const W := 160
const H := 55
const NOTES := ["PORTANTE STABILE", "ECO ANOMALO", "FREQUENZA FANTASMA", "RUMORE DI FONDO", "SECONDA VOCE?", "PACCHETTI PERSI", "SEGNALE DEBOLE"]

var state := ""
var image := Image.create_empty(W, H, false, Image.FORMAT_RGB8)
var texture := ImageTexture.create_from_image(image)
var freq := Label.new()
var time := Label.new()
var db := Label.new()
var note := Label.new()
var spec := TextureRect.new()
var wave := Control.new()
var blip := {}
var frame := 0
var level := 0.0
var wait := 0.0
var started := 0

func _ready():
	row(freq, time)
	spec.texture = texture
	spec.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	spec.custom_minimum_size = Vector2(316, 110)
	add_child(spec)
	wave.custom_minimum_size = Vector2(316, 34)
	wave.draw.connect(draw_wave)
	add_child(wave)
	row(db, note)
	visibility_changed.connect(restart)

func row(left: Label, right: Label):
	var box := HBoxContainer.new()
	add_child(box)
	for label in [left, right]:
		label.add_theme_font_size_override("font_size", 12)
		box.add_child(label)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL

func restart():
	if not visible:
		return
	image.fill(Color.BLACK)
	texture.update(image)
	blip = {}
	frame = 0
	started = Time.get_ticks_msec()

func lost() -> bool:
	return "perso" in state.to_lower() or "riconnessione" in state.to_lower()

func voice_at(low: float, high: float) -> float:
	var best := 0.0
	for bus in ["Mic", "Voce"]:
		var index := AudioServer.get_bus_index(bus)
		var analyzer: AudioEffectSpectrumAnalyzerInstance = AudioServer.get_bus_effect_instance(index, AudioServer.get_bus_effect_count(index) - 1)
		best = maxf(best, analyzer.get_magnitude_for_frequency_range(low, high).length())
	return clampf((linear_to_db(maxf(best, 0.00001)) + 100.0) / 70.0, 0.0, 1.0) * 255.0

func _process(delta):
	if not is_visible_in_tree():
		return
	wait -= delta
	if wait > 0:
		return
	wait = 0.08
	step()

func step():
	frame += 1
	var off := lost()
	if blip.is_empty() and randf() < 0.02:
		blip = {"row": 5 + randf() * 45, "left": 8 + randi() % 30, "drift": randf() * 0.8 - 0.4, "note": NOTES.pick_random()}
	image.blit_rect(image.duplicate(), Rect2i(1, 0, W - 1, H), Vector2i.ZERO)
	level = 0.0
	for y in H:
		var low := (1.0 - float(y + 1) / H) * 8000.0
		var voice := voice_at(low, low + 8000.0 / H)
		level += voice
		var v := randf() * 230 if off else maxf(voice, randf() * 55 + (30 if y > H * 0.8 else 0))
		if not blip.is_empty() and absf(y - blip.row) < 1.5:
			v = maxf(v, 190 + randf() * 60)
		var color := Color(v / 255, v / 255, v / 255) if off else hsl(maxf(0, 160 - v * 0.65) / 360, 0.8, minf(62, v / 4) / 100)
		image.set_pixel(W - 1, y, color)
	texture.update(image)
	wave.queue_redraw()
	if not blip.is_empty():
		blip.row += blip.drift
		blip.left -= 1
		if blip.left <= 0:
			blip = {}
	if frame % 8 == 1:
		freq.text = "%.3f MHz" % (446 + randf() * 0.2)
		db.text = "--- dBm" if off else "%d dBm" % roundi(-92 + level / H / 4 + randf() * 6)
		note.text = "SEGNALE PERSO" if off else str(blip.get("note", "IN ASCOLTO"))
		var seconds := (Time.get_ticks_msec() - started) / 1000
		time.text = "%02d:%02d" % [seconds / 60, seconds % 60]

func hsl(h: float, s: float, l: float) -> Color:
	var v := l + s * minf(l, 1 - l)
	return Color.from_hsv(h, 0.0 if v == 0 else 2 * (1 - l / v), v)

func draw_wave():
	var amp := 2 + level / H / 10
	var points := PackedVector2Array()
	for x in range(0, 317, 4):
		points.append(Vector2(x, 17 + sin(x / 9.0 + frame / 2.0) * amp * randf() * 1.6))
	wave.draw_polyline(points, Color("ff5468") if lost() else Color("78e3b2"), 1.5)
