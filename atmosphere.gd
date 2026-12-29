extends Node3D
# Meteo e orario in base al momento della partita:
# 0 tramonto sereno (prima di uscire), 1 notte serena (atto 1), 2 notte di pioggia (atto 2),
# 3 temporale (atto 3), 4 alba con neve (ultimo briefing e fine).

# cielo, luce ambiente, luce del sole/luna, energia, altezza in gradi
const LOOKS := [
	[Color(0.55, 0.22, 0.12), Color(0.55, 0.38, 0.35), Color(1.0, 0.5, 0.22), 0.9, 8.0],
	[Color(0.01, 0.015, 0.03), Color(0.25, 0.3, 0.42), Color(0.55, 0.65, 0.9), 0.25, 45.0],
	[Color(0.015, 0.018, 0.025), Color(0.22, 0.26, 0.34), Color(0.45, 0.52, 0.7), 0.14, 55.0],
	[Color(0.008, 0.008, 0.015), Color(0.18, 0.2, 0.3), Color(0.4, 0.45, 0.65), 0.08, 40.0],
	[Color(0.62, 0.45, 0.45), Color(0.6, 0.55, 0.65), Color(1.0, 0.72, 0.55), 0.7, 7.0]]

var moment := 0
var env: Environment
var sun: DirectionalLight3D
var sky: Color
var ambient: Color
var tint: Color
var power_now := 0.9
var angle := 8.0
var rain: GPUParticles3D
var snow: GPUParticles3D
var rain_sound := AudioStreamPlayer.new()
var flash := 0.0
var next_flash := 4.0

func setup(environment: Environment, light: DirectionalLight3D):
	env = environment
	sun = light
	sky = LOOKS[0][0]
	ambient = LOOKS[0][1]
	tint = LOOKS[0][2]

func _ready():
	rain = particles(5000, Vector2(0.015, 0.5), Color(0.65, 0.72, 0.85, 0.35), 18.0, 1.2, 2.0, BaseMaterial3D.BILLBOARD_FIXED_Y)
	snow = particles(3500, Vector2(0.05, 0.05), Color(1, 1, 1, 0.85), 1.6, 9.0, 25.0, BaseMaterial3D.BILLBOARD_ENABLED)
	# niente pioggia o neve dentro la casetta
	for r in [[1.75, Vector3(8.8, 3.5, 6.8)], [9.9, Vector3(6.8, 0.8, 6.4)]]:   # baracca e tetto torre
		var roof := GPUParticlesCollisionBox3D.new()
		roof.position.y = r[0]
		roof.size = r[1]
		add_child(roof)
	rain_sound.stream = noise()
	rain_sound.volume_db = -60.0
	add_child(rain_sound)
	rain_sound.play()

func particles(amount: int, size: Vector2, color: Color, speed: float, life: float, spread: float, billboard: int) -> GPUParticles3D:
	var process := ParticleProcessMaterial.new()
	process.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	process.emission_box_extents = Vector3(18, 0.5, 18)
	process.direction = Vector3.DOWN
	process.spread = spread
	process.initial_velocity_min = speed * 0.8
	process.initial_velocity_max = speed * 1.2
	process.gravity = Vector3.ZERO
	process.collision_mode = ParticleProcessMaterial.COLLISION_HIDE_ON_CONTACT
	var look := StandardMaterial3D.new()
	look.albedo_color = color
	look.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	look.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	look.billboard_mode = billboard
	var quad := QuadMesh.new()
	quad.size = size
	quad.material = look
	var p := GPUParticles3D.new()
	p.amount = amount
	p.lifetime = life
	p.preprocess = life
	p.process_material = process
	p.draw_pass_1 = quad
	p.visibility_aabb = AABB(Vector3(-22, -20, -22), Vector3(44, 24, 44))
	p.emitting = false
	add_child(p)
	return p

# fruscio della pioggia generato al volo
func noise() -> AudioStreamWAV:
	var data := PackedByteArray()
	data.resize(44100 * 2)
	var last := 0.0
	for i in 44100:
		last = lerpf(last, randf_range(-1.0, 1.0), 0.35)
		data.encode_s16(i * 2, int(last * 12000))
	var s := AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = 44100
	s.data = data
	s.loop_mode = AudioStreamWAV.LOOP_FORWARD
	s.loop_end = 44100
	return s

func _process(delta):
	var goal: Array = LOOKS[moment]
	var k := 1.0 - exp(-delta / 6.0)   # cambio graduale
	sky = sky.lerp(goal[0], k)
	ambient = ambient.lerp(goal[1], k)
	tint = tint.lerp(goal[2], k)
	power_now = lerpf(power_now, goal[3], k)
	angle = lerpf(angle, goal[4], k)
	flash = maxf(flash - delta * 4.0, 0.0)
	if moment == 3:
		next_flash -= delta
		if next_flash <= 0:
			flash = 1.0
			next_flash = randf_range(3.0, 11.0)
	env.background_color = sky.lerp(Color(0.6, 0.65, 0.85), flash)
	env.fog_light_color = env.background_color
	# con le telecamere l'ambiente è già amplificato: si usa la tinta della notte
	env.ambient_light_color = LOOKS[1][1] if env.ambient_light_energy > 1.0 else ambient
	sun.light_color = tint
	sun.light_energy = power_now + flash * 2.5
	sun.rotation_degrees.x = -angle

	rain.emitting = moment == 2 or moment == 3
	rain.amount_ratio = 1.0 if moment == 3 else 0.55
	snow.emitting = moment == 4
	var volume := -18.0 if moment == 3 else (-26.0 if moment == 2 else -60.0)
	rain_sound.volume_db = move_toward(rain_sound.volume_db, volume, delta * 20.0)
	var view := get_viewport().get_camera_3d()
	if view:
		var above := Vector3(view.global_position.x, 14, view.global_position.z)
		rain.global_position = above
		snow.global_position = Vector3(above.x, 11, above.z)
