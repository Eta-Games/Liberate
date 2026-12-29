extends Node
# Microfono e altoparlante del Centralinista: PCM 16 bit mono a 16 kHz.
const RATE := 16000.0
var live := false
var muted := false
var send_packet: Callable
var capture := AudioEffectCapture.new()
var output := AudioStreamPlayer.new()
var queues := {}
var capacity := 0

func _ready():
	var bus := AudioServer.bus_count
	AudioServer.add_bus(bus)
	AudioServer.set_bus_name(bus, "Mic")
	AudioServer.add_bus_effect(bus, capture)
	AudioServer.add_bus_effect(bus, AudioEffectSpectrumAnalyzer.new())
	AudioServer.set_bus_volume_db(bus, -80.0)
	AudioServer.add_bus(bus + 1)
	AudioServer.set_bus_name(bus + 1, "Voce")
	AudioServer.add_bus_effect(bus + 1, AudioEffectSpectrumAnalyzer.new())
	var mic := AudioStreamPlayer.new()
	mic.stream = AudioStreamMicrophone.new()
	mic.bus = "Mic"
	add_child(mic)
	mic.play()
	var generator := AudioStreamGenerator.new()
	generator.mix_rate = RATE
	generator.buffer_length = 0.2
	output.stream = generator
	output.bus = "Voce"
	add_child(output)
	output.play()

func set_live(value: bool):
	if value == live:
		return
	live = value
	muted = false
	capture.clear_buffer()
	queues.clear()

func receive(packet: PackedByteArray):
	if not live or packet.size() < 3:
		return
	var queue: Array = queues.get_or_add(packet[0], [])
	for i in range(1, packet.size() - 1, 2):
		queue.append(packet.decode_s16(i) / 32768.0)
	if queue.size() > RATE:
		queues[packet[0]] = queue.slice(queue.size() - 3200)

func _process(_delta):
	var step := AudioServer.get_mix_rate() / RATE
	var block := int(1024 * step)
	while capture.get_frames_available() >= block:
		var frames := capture.get_buffer(block)
		if live and not muted:
			var data := PackedByteArray()
			data.resize(2048)
			for i in 1024:
				data.encode_s16(i * 2, int(clampf(frames[int(i * step)].x, -1, 1) * 32767))
			send_packet.call(data)
	var playback: AudioStreamGeneratorPlayback = output.get_stream_playback()
	var count := 0
	for queue in queues.values():
		count = maxi(count, queue.size())
	var free := playback.get_frames_available()
	capacity = maxi(capacity, free)
	# a uscita vuota aspetta 120 ms di voce, così la rete irregolare non la spezzetta
	if free >= capacity and count < int(RATE * 0.12):
		return
	count = mini(count, free)
	if count <= 0:
		return
	var mix := PackedFloat32Array()
	mix.resize(count)
	for id in queues:
		var queue: Array = queues[id]
		for i in mini(count, queue.size()):
			mix[i] += queue[i]
		queues[id] = queue.slice(count)
	for sample in mix:
		playback.push_frame(Vector2.ONE * clampf(sample, -1, 1))
