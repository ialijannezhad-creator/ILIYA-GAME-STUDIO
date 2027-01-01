extends Node3D

const TRACK_RADIUS := 72.0
const TRACK_WIDTH := 13.0
const SEGMENTS := 240
const MAX_SPEED := 34.0

var car: VehicleBody3D
var camera: Camera3D
var speed_label: Label
var lap_label: Label
var timer_label: Label
var race_time := 0.0
var lap := 1
var last_progress := 0.0
var elapsed_progress := 0.0
var touch_gas := false
var touch_brake := false
var touch_left := false
var touch_right := false

func _ready() -> void:
	_setup_input()
	_build_world()
	_build_car()
	_build_camera()
	_build_hud()
	set_process(true)

func _setup_input() -> void:
	_add_key("accelerate", KEY_W)
	_add_key("accelerate", KEY_UP)
	_add_key("brake", KEY_S)
	_add_key("brake", KEY_DOWN)
	_add_key("steer_left", KEY_A)
	_add_key("steer_left", KEY_LEFT)
	_add_key("steer_right", KEY_D)
	_add_key("steer_right", KEY_RIGHT)
	_add_key("handbrake", KEY_SPACE)

func _add_key(action: String, keycode: Key) -> void:
	if not InputMap.has_action(action):
		InputMap.add_action(action)
	var event := InputEventKey.new()
	event.physical_keycode = keycode
	InputMap.action_add_event(action, event)

func _track_point(t: float) -> Vector3:
	var a := t * TAU
	var r := TRACK_RADIUS + sin(a * 3.0) * 9.0
	return Vector3(cos(a) * r, sin(a * 2.0) * 2.0, sin(a) * r * 0.78)

func _track_tangent(t: float) -> Vector3:
	return (_track_point(t + 0.001) - _track_point(t - 0.001)).normalized()

func _build_world() -> void:
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.13, 0.28, 0.43)
	sky_mat.sky_horizon_color = Color(0.72, 0.79, 0.78)
	sky_mat.ground_bottom_color = Color(0.12, 0.16, 0.13)
	sky_mat.ground_horizon_color = Color(0.45, 0.51, 0.43)
	sky.sky_material = sky_mat
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	world_env.environment = env
	add_child(world_env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, -32, 0)
	sun.light_energy = 1.25
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 110.0
	add_child(sun)

	var ground := MeshInstance3D.new()
	var ground_mesh := PlaneMesh.new()
	ground_mesh.size = Vector2(520, 520)
	ground.mesh = ground_mesh
	ground.rotation_degrees.x = -90
	ground.position.y = -2.2
	ground.material_override = _mat(Color(0.20, 0.30, 0.20), 1.0)
	add_child(ground)

	_build_road()
	_build_mountains_and_trees()

func _build_road() -> void:
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	for i in range(SEGMENTS + 1):
		var t := float(i) / float(SEGMENTS)
		var center := _track_point(t)
		var tangent := _track_tangent(t)
		var side := Vector3(-tangent.z, 0, tangent.x).normalized()
		vertices.append(center + side * TRACK_WIDTH * 0.5)
		vertices.append(center - side * TRACK_WIDTH * 0.5)
		if i < SEGMENTS:
			var base := i * 2
			indices.append_array(PackedInt32Array([base, base + 2, base + 1, base + 1, base + 2, base + 3]))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_INDEX] = indices
	var road_mesh := ArrayMesh.new()
	road_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var road := MeshInstance3D.new()
	road.mesh = road_mesh
	road.material_override = _mat(Color(0.105, 0.12, 0.13), 0.94)
	road.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(road)

	for edge_sign in [-1.0, 1.0]:
		var edge := MeshInstance3D.new()
		var edge_mesh := BoxMesh.new()
		edge_mesh.size = Vector3(0.22, 0.08, 1.0)
		edge.mesh = edge_mesh
		edge.material_override = _mat(Color(0.88, 0.78, 0.55), 0.7)
		for i in range(0, SEGMENTS, 5):
			var t := float(i) / float(SEGMENTS)
			var center := _track_point(t)
			var tangent := _track_tangent(t)
			var side := Vector3(-tangent.z, 0, tangent.x).normalized()
			var marker := MeshInstance3D.new()
			marker.mesh = edge_mesh
			marker.material_override = edge.material_override
			marker.position = center + side * edge_sign * (TRACK_WIDTH * 0.5 - 0.5) + Vector3.UP * 0.08
			marker.look_at(marker.position + tangent, Vector3.UP)
			add_child(marker)
		edge.queue_free()

func _build_mountains_and_trees() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 78231
	for ring in range(3):
		for i in range(28):
			var a := float(i) / 28.0 * TAU
			var radius := 175.0 + ring * 45.0 + rng.randf_range(-12.0, 12.0)
			var height := rng.randf_range(28.0, 55.0)
			var mountain := MeshInstance3D.new()
			var cone := CylinderMesh.new()
			cone.top_radius = 0.0
			cone.bottom_radius = rng.randf_range(15.0, 24.0)
			cone.height = height
			cone.radial_segments = 7
			mountain.mesh = cone
			mountain.position = Vector3(cos(a) * radius, height * 0.5 - 1.0, sin(a) * radius * 0.78)
			mountain.material_override = _mat([Color(0.30, 0.39, 0.40), Color(0.39, 0.46, 0.43), Color(0.48, 0.51, 0.46)][ring], 1.0)
			add_child(mountain)

	for i in range(190):
		var t := rng.randf()
		var center := _track_point(t)
		var tangent := _track_tangent(t)
		var side := Vector3(-tangent.z, 0, tangent.x).normalized()
		var distance := rng.randf_range(13.0, 42.0)
		var sign := -1.0 if rng.randf() < 0.5 else 1.0
		var tree := Node3D.new()
		tree.position = center + side * distance * sign
		var trunk := MeshInstance3D.new()
		var trunk_mesh := CylinderMesh.new()
		trunk_mesh.top_radius = 0.22
		trunk_mesh.bottom_radius = 0.38
		trunk_mesh.height = 2.6
		trunk.mesh = trunk_mesh
		trunk.position.y = 1.3
		trunk.material_override = _mat(Color(0.25, 0.16, 0.10), 1.0)
		tree.add_child(trunk)
		for level in range(3):
			var crown := MeshInstance3D.new()
			var crown_mesh := PrismMesh.new()
			crown_mesh.size = Vector3(4.8 - level * 0.7, 4.2, 4.8 - level * 0.7)
			crown.mesh = crown_mesh
			crown.position.y = 3.1 + level * 1.35
			crown.material_override = _mat([Color(0.08, 0.25, 0.16), Color(0.12, 0.32, 0.19), Color(0.18, 0.38, 0.22)][level], 0.92)
			tree.add_child(crown)
		add_child(tree)

func _build_car() -> void:
	car = VehicleBody3D.new()
	car.mass = 1150.0
	car.engine_force = 0.0
	car.brake = 0.0
	car.steering = 0.0
	car.position = _track_point(0.0) + Vector3.UP * 1.0
	car.rotation.y = atan2(_track_tangent(0.0).x, _track_tangent(0.0).z)
	add_child(car)

	var chassis_shape := CollisionShape3D.new()
	var box_shape := BoxShape3D.new()
	box_shape.size = Vector3(2.0, 0.65, 4.2)
	chassis_shape.shape = box_shape
	chassis_shape.position.y = 0.65
	car.add_child(chassis_shape)

	var body := MeshInstance3D.new()
	var body_mesh := BoxMesh.new()
	body_mesh.size = Vector3(2.05, 0.62, 4.25)
	body.mesh = body_mesh
	body.position.y = 0.72
	body.material_override = _mat(Color(0.72, 0.045, 0.065), 0.24, 0.72)
	car.add_child(body)

	var cabin := MeshInstance3D.new()
	var cabin_mesh := BoxMesh.new()
	cabin_mesh.size = Vector3(1.62, 0.76, 2.0)
	cabin.mesh = cabin_mesh
	cabin.position = Vector3(0, 1.34, -0.12)
	cabin.material_override = _mat(Color(0.045, 0.10, 0.15), 0.14, 0.42)
	car.add_child(cabin)

	for x in [-0.94, 0.94]:
		for z in [-1.35, 1.35]:
			var wheel := VehicleWheel3D.new()
			wheel.position = Vector3(x, 0.42, z)
			wheel.wheel_radius = 0.43
			wheel.wheel_rest_length = 0.18
			wheel.suspension_travel = 0.22
			wheel.suspension_stiffness = 28.0
			wheel.damping_compression = 0.8
			wheel.damping_relaxation = 0.9
			wheel.use_as_traction = z < 0.0
			wheel.use_as_steering = z > 0.0
			var wheel_mesh := MeshInstance3D.new()
			var cylinder := CylinderMesh.new()
			cylinder.top_radius = 0.43
			cylinder.bottom_radius = 0.43
			cylinder.height = 0.30
			cylinder.radial_segments = 20
			wheel_mesh.mesh = cylinder
			wheel_mesh.rotation_degrees.z = 90
			wheel_mesh.material_override = _mat(Color(0.035, 0.04, 0.045), 0.95)
			wheel.add_child(wheel_mesh)
			car.add_child(wheel)

func _build_camera() -> void:
	camera = Camera3D.new()
	camera.fov = 72.0
	camera.current = true
	camera.position = car.position + Vector3(0, 6, 11)
	add_child(camera)

func _build_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	var panel := PanelContainer.new()
	panel.position = Vector2(18, 18)
	panel.custom_minimum_size = Vector2(220, 94)
	layer.add_child(panel)
	var stack := VBoxContainer.new()
	panel.add_child(stack)
	speed_label = Label.new()
	speed_label.text = "0 KM/H"
	speed_label.add_theme_font_size_override("font_size", 26)
	stack.add_child(speed_label)
	lap_label = Label.new()
	lap_label.text = "LAP 1 / 3"
	stack.add_child(lap_label)
	timer_label = Label.new()
	timer_label.text = "00:00"
	stack.add_child(timer_label)

	var controls := HBoxContainer.new()
	controls.anchor_left = 0.5
	controls.anchor_top = 1.0
	controls.anchor_right = 0.5
	controls.anchor_bottom = 1.0
	controls.offset_left = -230
	controls.offset_top = -100
	controls.offset_right = 230
	controls.offset_bottom = -24
	controls.alignment = BoxContainer.ALIGNMENT_CENTER
	layer.add_child(controls)
	_add_touch_button(controls, "LEFT", "steer_left")
	_add_touch_button(controls, "BRAKE", "brake")
	_add_touch_button(controls, "GAS", "accelerate")
	_add_touch_button(controls, "RIGHT", "steer_right")

func _add_touch_button(parent: HBoxContainer, caption: String, action: String) -> void:
	var button := Button.new()
	button.text = caption
	button.custom_minimum_size = Vector2(96, 68)
	button.add_theme_font_size_override("font_size", 17)
	button.button_down.connect(func(): _set_touch_action(action, true))
	button.button_up.connect(func(): _set_touch_action(action, false))
	parent.add_child(button)

func _set_touch_action(action: String, pressed: bool) -> void:
	match action:
		"accelerate": touch_gas = pressed
		"brake": touch_brake = pressed
		"steer_left": touch_left = pressed
		"steer_right": touch_right = pressed

func _process(delta: float) -> void:
	if not is_instance_valid(car):
		return
	var gas := Input.is_action_pressed("accelerate") or touch_gas
	var braking := Input.is_action_pressed("brake") or touch_brake
	var left := Input.is_action_pressed("steer_left") or touch_left
	var right := Input.is_action_pressed("steer_right") or touch_right
	car.engine_force = 1850.0 if gas else 0.0
	car.brake = 42.0 if braking else (5.0 if not gas else 0.0)
	var steer_input := float(right) - float(left)
	car.steering = lerp(car.steering, steer_input * 0.42, delta * 4.5)
	if Input.is_action_pressed("handbrake"):
		car.brake = 80.0

	race_time += delta
	var forward_speed := absf(car.linear_velocity.dot(-car.global_transform.basis.z))
	speed_label.text = "%03d KM/H" % int(forward_speed * 3.6)
	timer_label.text = "%02d:%02d" % [int(race_time) / 60, int(race_time) % 60]

	var local := car.global_position
	var t := _nearest_track_progress(local)
	if t < last_progress - 0.65 and race_time > 4.0:
		lap += 1
		lap_label.text = "LAP %d / 3" % mini(lap, 3)
		if lap > 3:
			lap = 1
			race_time = 0.0
			car.global_position = _track_point(0.0) + Vector3.UP
	last_progress = t

	var target := car.global_position + car.global_transform.basis.z * 10.5 + Vector3.UP * 5.2
	camera.global_position = camera.global_position.lerp(target, 1.0 - exp(-delta * 4.0))
	camera.look_at(car.global_position + Vector3.UP * 1.0, Vector3.UP)

func _nearest_track_progress(position: Vector3) -> float:
	var best_t := 0.0
	var best_distance := INF
	for i in range(SEGMENTS):
		var t := float(i) / float(SEGMENTS)
		var distance := position.distance_squared_to(_track_point(t))
		if distance < best_distance:
			best_distance = distance
			best_t = t
	return best_t

func _mat(color: Color, roughness: float, metalness: float = 0.0) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	material.metallic = metalness
	return material
