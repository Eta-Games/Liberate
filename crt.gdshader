shader_type canvas_item;

// vista delle telecamere di sorveglianza
uniform sampler2D screen : hint_screen_texture, filter_linear;
uniform float glitch = 0.0;

float rnd(vec2 p) {
	return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void fragment() {
	vec2 c = SCREEN_UV - 0.5;
	vec2 uv = 0.5 + c * (1.0 + 0.11 * dot(c, c)) * 0.97; // obiettivo grandangolare
	float row = floor(uv.y * 90.0);
	float tick = floor(TIME * 24.0);
	float band = smoothstep(0.06, 0.0, abs(uv.y - fract(TIME * 0.11)));
	uv.x += (rnd(vec2(row, tick)) - 0.5) * (0.002 + band * 0.008 + glitch * 0.18);
	uv.y = fract(uv.y + glitch * glitch * 0.25);
	float shift = 0.0016 + glitch * 0.02;
	vec3 col = vec3(texture(screen, uv + vec2(shift, 0.0)).r, texture(screen, uv).g, texture(screen, uv - vec2(shift, 0.0)).b);
	float lum = pow(dot(col, vec3(0.299, 0.587, 0.114)), 0.85) * 1.15;
	col = mix(col, lum * vec3(0.78, 1.0, 0.82), 0.85); // quasi monocromatico, verdognolo
	col *= 0.86 + 0.14 * step(0.5, fract(FRAGCOORD.y / 3.0));
	col += (rnd(floor(FRAGCOORD.xy / 2.0) + tick) - 0.5) * (0.11 + glitch * 0.9);
	col += band * 0.04;
	col *= smoothstep(0.85, 0.3, length(c));
	vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
	COLOR = vec4(col * inside.x * inside.y, 1.0);
}
