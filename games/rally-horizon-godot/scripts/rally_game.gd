extends Node3D

const TRACK_RADIUS := 72.0
const TRACK_WIDTH := 13.0
const SEGMENTS := 240
const MAX_SPEED := 34.0
const CAR_SCENE_PATH := "res://assets/rally_vehicle.glb"
const MAX_ENGINE_FORCE := 2600.0
const MAX_BRAKE_FORCE := 62.0

var car: VehicleBody3D
var camera: Camera3D
var imported_vehicle: Node3D
var physics_wheels: Array[VehicleWheel3D] = []
var wheel_visual_pivots: Array[Node3D] = []
var smoothed_throttle := 0.0
var smoothed_steering := 0.0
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
var active_screen_touches: Dictionary = {}
var off_track_time := 0.0
var recovery_cooldown := 0.0

func _ready() -> void:
	_setup_input()
	_build_world()
	_build_car()
	_build_camera()
	_build_hud()
	set_process(true)
	set_physics_process(true)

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
	return Vector3(cos(a) * r, 0.45 + sin(a * 2.0) * 0.42, sin(a) * r * 0.78)

func _track_tangent(t: float) -> Vector3:
	return (_track_point(t + 0.001) - _track_point(t - 0.001)).normalized()

func _build_world() -> void:
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.055, 0.13, 0.25)
	sky_mat.sky_horizon_color = Color(0.88, 0.57, 0.36)
	sky_mat.ground_bottom_color = Color(0.075, 0.09, 0.10)
	sky_mat.ground_horizon_color = Color(0.34, 0.30, 0.25)
	sky.sky_material = sky_mat
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_intensity = 0.28
	env.glow_strength = 0.55
	env.ambient_light_energy = 0.82
	env.tonemap_exposure = 1.05
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	world_env.environment = env
	add_child(world_env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-34, -28, 0)
	sun.light_color = Color(1.0, 0.86, 0.70)
	sun.light_energy = 1.45
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 115.0
	sun.shadow_bias = 0.035
	sun.shadow_normal_bias = 1.4
	add_child(sun)

	_build_terrain()
	_build_road()
	_build_mountains_and_trees()

func _build_terrain() -> void:
	var terrain_noise := FastNoiseLite.new()
	terrain_noise.noise_type = FastNoiseLite.TYPE_SIMPLEX
	terrain_noise.frequency = 0.012
	terrain_noise.fractal_octaves = 4
	terrain_noise.fractal_gain = 0.48
	var detail_noise := FastNoiseLite.new()
	detail_noise.noise_type = FastNoiseLite.TYPE_SIMPLEX
	detail_noise.frequency = 0.045
	detail_noise.fractal_octaves = 3

	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var resolution := 48
	var extent := 260.0
	var step := (extent * 2.0) / float(resolution)
	for z_index in range(resolution):
		for x_index in range(resolution):
			var x0 := -extent + float(x_index) * step
			var x1 := x0 + step
			var z0 := -extent + float(z_index) * step
			var z1 := z0 + step
			var p00 := Vector3(x0, _terrain_height(terrain_noise, detail_noise, x0, z0), z0)
			var p10 := Vector3(x1, _terrain_height(terrain_noise, detail_noise, x1, z0), z0)
			var p01 := Vector3(x0, _terrain_height(terrain_noise, detail_noise, x0, z1), z1)
			var p11 := Vector3(x1, _terrain_height(terrain_noise, detail_noise, x1, z1), z1)
			surface.set_uv(Vector2(float(x_index) / 6.0, float(z_index) / 6.0))
			surface.add_vertex(p00)
			surface.set_uv(Vector2(float(x_index) / 6.0, float(z_index + 1) / 6.0))
			surface.add_vertex(p01)
			surface.set_uv(Vector2(float(x_index + 1) / 6.0, float(z_index) / 6.0))
			surface.add_vertex(p10)
			surface.set_uv(Vector2(float(x_index + 1) / 6.0, float(z_index) / 6.0))
			surface.add_vertex(p10)
			surface.set_uv(Vector2(float(x_index) / 6.0, float(z_index + 1) / 6.0))
			surface.add_vertex(p01)
			surface.set_uv(Vector2(float(x_index + 1) / 6.0, float(z_index + 1) / 6.0))
			surface.add_vertex(p11)
	surface.generate_normals()
	var terrain_mesh := surface.commit()
	var terrain := MeshInstance3D.new()
	terrain.name = "PBR_Mountain_Terrain"
	terrain.mesh = terrain_mesh
	terrain.material_override = _surface_mat(Color(0.25, 0.34, 0.22), 0.98, 0.035, 0.0)
	add_child(terrain)
	var terrain_body := StaticBody3D.new()
	var terrain_collision := CollisionShape3D.new()
	terrain_collision.shape = terrain_mesh.create_trimesh_shape()
	terrain_body.add_child(terrain_collision)
	add_child(terrain_body)

func _terrain_height(large_noise: FastNoiseLite, detail_noise: FastNoiseLite, x: float, z: float) -> float:
	return -0.15 + large_noise.get_noise_2d(x, z) * 0.42 + detail_noise.get_noise_2d(x, z) * 0.12

func _build_road() -> void:
	_create_track_strip(TRACK_WIDTH + 4.2, _surface_mat(Color(0.34, 0.29, 0.20), 1.0, 0.16), "GravelShoulders")
	_create_track_strip(TRACK_WIDTH, _surface_mat(Color(0.105, 0.105, 0.11), 0.94, 0.20), "AsphaltRoad")
	_create_track_strip(TRACK_WIDTH - 1.0, _surface_mat(Color(0.14, 0.14, 0.145), 0.91, 0.32), "RoadCenter")
	_build_road_collision_deck()
	_build_roadside_barriers()
	var marker_mesh := BoxMesh.new()
	marker_mesh.size = Vector3(0.42, 0.16, 1.45)
	var marker_batch := MultiMesh.new()
	marker_batch.transform_format = MultiMesh.TRANSFORM_3D
	marker_batch.mesh = marker_mesh
	marker_batch.instance_count = int(ceil(float(SEGMENTS) / 4.0)) * 2
	var marker_index := 0
	for edge_sign: float in [-1.0, 1.0]:
		for i in range(0, SEGMENTS, 4):
			var t := float(i) / float(SEGMENTS)
			var center := _track_point(t)
			var tangent := _track_tangent(t)
			var side := Vector3(-tangent.z, 0.0, tangent.x).normalized()
			var position := center + side * edge_sign * (TRACK_WIDTH * 0.5 + 0.35) + Vector3.UP * 0.12
			marker_batch.set_instance_transform(marker_index, Transform3D(Basis(Vector3.UP, atan2(tangent.x, tangent.z)), position))
			marker_index += 1
	var marker_instance := MultiMeshInstance3D.new()
	marker_instance.multimesh = marker_batch
	marker_instance.material_override = _mat(Color(0.92, 0.83, 0.65), 0.78)
	add_child(marker_instance)
	var rail_mesh := BoxMesh.new()
	rail_mesh.size = Vector3(0.28, 0.62, 2.2)
	var rail_batch := MultiMesh.new()
	rail_batch.transform_format = MultiMesh.TRANSFORM_3D
	rail_batch.mesh = rail_mesh
	rail_batch.instance_count = int(ceil(float(SEGMENTS) / 3.0)) * 2
	var rail_index := 0
	for edge_sign: float in [-1.0, 1.0]:
		for i in range(0, SEGMENTS, 3):
			var t := float(i) / float(SEGMENTS)
			var center := _track_point(t)
			var tangent := _track_tangent(t)
			var side := Vector3(-tangent.z, 0.0, tangent.x).normalized()
			var position := center + side * edge_sign * (TRACK_WIDTH * 0.5 + 2.05) + Vector3.UP * 0.62
			rail_batch.set_instance_transform(rail_index, Transform3D(Basis(Vector3.UP, atan2(tangent.x, tangent.z)), position))
			rail_index += 1
	var rails := MultiMeshInstance3D.new()
	rails.multimesh = rail_batch
	rails.material_override = _mat(Color(0.48, 0.53, 0.56), 0.42, 0.62)
	add_child(rails)

func _build_road_collision_deck() -> void:
	# A continuous set of overlapping box colliders is deliberately used instead
	# of relying on thin render-mesh trimesh colliders for the drivable surface.
	# This gives VehicleBody3D a dependable, solid road even on mobile physics.
	var deck := StaticBody3D.new()
	deck.name = "ContinuousDrivableRoadCollision"
	deck.collision_layer = 1
	deck.collision_mask = 1
	var deck_width := TRACK_WIDTH + 3.6
	var deck_thickness := 1.25
	for i in range(SEGMENTS):
		var t0 := float(i) / float(SEGMENTS)
		var t1 := float(i + 1) / float(SEGMENTS)
		var p0 := _track_point(t0)
		var p1 := _track_point(t1)
		var midpoint := (p0 + p1) * 0.5
		var tangent := (p1 - p0).normalized()
		var segment_length := Vector2(p1.x - p0.x, p1.z - p0.z).length()
		var slab := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = Vector3(deck_width, deck_thickness, segment_length + 0.48)
		slab.shape = shape
		slab.position = Vector3(midpoint.x, midpoint.y + 0.055 - deck_thickness * 0.5, midpoint.z)
		slab.rotation.y = atan2(tangent.x, tangent.z)
		deck.add_child(slab)
	add_child(deck)


func _build_roadside_barriers() -> void:
	var barrier_body := StaticBody3D.new()
	barrier_body.name = "RoadsideSafetyBarrierCollision"
	barrier_body.collision_layer = 1
	barrier_body.collision_mask = 1
	var barrier_offset := TRACK_WIDTH * 0.5 + 2.05
	for side_sign: float in [-1.0, 1.0]:
		for i in range(SEGMENTS):
			var t0 := float(i) / float(SEGMENTS)
			var t1 := float(i + 1) / float(SEGMENTS)
			var p0 := _track_point(t0)
			var p1 := _track_point(t1)
			var tangent := (p1 - p0).normalized()
			var side := Vector3(-tangent.z, 0.0, tangent.x).normalized()
			var midpoint := (p0 + p1) * 0.5 + side * side_sign * barrier_offset
			var length := Vector2(p1.x - p0.x, p1.z - p0.z).length() + 0.38
			var collider := CollisionShape3D.new()
			var shape := BoxShape3D.new()
			shape.size = Vector3(0.38, 0.92, length)
			collider.shape = shape
			collider.position = midpoint + Vector3.UP * 0.46
			collider.rotation.y = atan2(tangent.x, tangent.z)
			barrier_body.add_child(collider)
	add_child(barrier_body)

func _create_track_strip(full_width: float, material: Material, strip_name: String) -> void:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(SEGMENTS):
		var t0 := float(i) / float(SEGMENTS)
		var t1 := float(i + 1) / float(SEGMENTS)
		var center0 := _track_point(t0) + Vector3.UP * 0.055
		var center1 := _track_point(t1) + Vector3.UP * 0.055
		var tangent0 := _track_tangent(t0)
		var tangent1 := _track_tangent(t1)
		var side0 := Vector3(-tangent0.z, 0.0, tangent0.x).normalized()
		var side1 := Vector3(-tangent1.z, 0.0, tangent1.x).normalized()
		var left0 := center0 + side0 * full_width * 0.5
		var right0 := center0 - side0 * full_width * 0.5
		var left1 := center1 + side1 * full_width * 0.5
		var right1 := center1 - side1 * full_width * 0.5
		surface.set_uv(Vector2(0.0, t0 * 36.0))
		surface.add_vertex(left0)
		surface.set_uv(Vector2(0.0, t1 * 36.0))
		surface.add_vertex(left1)
		surface.set_uv(Vector2(1.0, t0 * 36.0))
		surface.add_vertex(right0)
		surface.set_uv(Vector2(1.0, t0 * 36.0))
		surface.add_vertex(right0)
		surface.set_uv(Vector2(0.0, t1 * 36.0))
		surface.add_vertex(left1)
		surface.set_uv(Vector2(1.0, t1 * 36.0))
		surface.add_vertex(right1)
	surface.generate_normals()
	var mesh := surface.commit()
	var road := MeshInstance3D.new()
	road.name = strip_name
	road.mesh = mesh
	road.material_override = material
	road.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(road)
func _build_mountains_and_trees() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 78231

	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 1.0
	cone.height = 1.0
	cone.radial_segments = 9
	for ring in range(3):
		var mountain_multimesh := MultiMesh.new()
		mountain_multimesh.transform_format = MultiMesh.TRANSFORM_3D
		mountain_multimesh.mesh = cone
		mountain_multimesh.instance_count = 28
		for i in range(28):
			var a := float(i) / 28.0 * TAU
			var radius := 175.0 + ring * 45.0 + rng.randf_range(-12.0, 12.0)
			var height := rng.randf_range(28.0, 55.0)
			var basis := Basis.IDENTITY.scaled(Vector3(rng.randf_range(15.0, 24.0), height, rng.randf_range(15.0, 24.0)))
			var position := Vector3(cos(a) * radius, height * 0.5 - 1.0, sin(a) * radius * 0.78)
			mountain_multimesh.set_instance_transform(i, Transform3D(basis, position))
		var mountain_batch := MultiMeshInstance3D.new()
		mountain_batch.multimesh = mountain_multimesh
		mountain_batch.material_override = _mat([Color(0.30, 0.39, 0.40), Color(0.39, 0.46, 0.43), Color(0.48, 0.51, 0.46)][ring], 0.98)
		add_child(mountain_batch)

	var tree_positions: Array[Vector3] = []
	var tree_scales: Array[float] = []
	for i in range(110):
		var t := rng.randf()
		var center := _track_point(t)
		var tangent := _track_tangent(t)
		var side := Vector3(-tangent.z, 0, tangent.x).normalized()
		var distance := rng.randf_range(14.0, 44.0)
		var side_sign := -1.0 if rng.randf() < 0.5 else 1.0
		tree_positions.append(center + side * distance * side_sign)
		tree_scales.append(rng.randf_range(0.78, 1.18))

	var trunk_mesh := CylinderMesh.new()
	trunk_mesh.top_radius = 0.22
	trunk_mesh.bottom_radius = 0.38
	trunk_mesh.height = 1.0
	var trunks := MultiMesh.new()
	trunks.transform_format = MultiMesh.TRANSFORM_3D
	trunks.mesh = trunk_mesh
	trunks.instance_count = tree_positions.size()
	for i in range(tree_positions.size()):
		var scale := tree_scales[i]
		var basis := Basis.IDENTITY.scaled(Vector3(scale, 2.6 * scale, scale))
		trunks.set_instance_transform(i, Transform3D(basis, tree_positions[i] + Vector3.UP * 1.3 * scale))
	var trunk_batch := MultiMeshInstance3D.new()
	trunk_batch.multimesh = trunks
	trunk_batch.material_override = _mat(Color(0.25, 0.16, 0.10), 0.98)
	add_child(trunk_batch)

	var crown_mesh := PrismMesh.new()
	crown_mesh.size = Vector3.ONE
	for level in range(3):
		var crowns := MultiMesh.new()
		crowns.transform_format = MultiMesh.TRANSFORM_3D
		crowns.mesh = crown_mesh
		crowns.instance_count = tree_positions.size()
		var crown_size := 4.8 - float(level) * 0.7
		for i in range(tree_positions.size()):
			var scale := tree_scales[i]
			var basis := Basis.IDENTITY.scaled(Vector3(crown_size * scale, 4.2 * scale, crown_size * scale))
			var position := tree_positions[i] + Vector3.UP * (3.1 + float(level) * 1.35) * scale
			crowns.set_instance_transform(i, Transform3D(basis, position))
		var crown_batch := MultiMeshInstance3D.new()
		crown_batch.multimesh = crowns
		crown_batch.material_override = _mat([Color(0.08, 0.25, 0.16), Color(0.12, 0.32, 0.19), Color(0.18, 0.38, 0.22)][level], 0.94)
		add_child(crown_batch)

func _build_car() -> void:
	car = VehicleBody3D.new()
	car.mass = 1280.0
	car.linear_damp = 0.04
	car.angular_damp = 2.0
	car.center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	car.center_of_mass = Vector3(0.0, -0.22, 0.0)
	car.position = _track_point(0.0) + Vector3.UP * 0.86
	# VehicleBody3D faces local -Z; align that forward axis with the track tangent.
	var start_tangent := _track_tangent(0.0)
	car.rotation.y = atan2(-start_tangent.x, -start_tangent.z)
	add_child(car)

	var chassis_shape := CollisionShape3D.new()
	var box_shape := BoxShape3D.new()
	box_shape.size = Vector3(1.95, 0.72, 4.15)
	chassis_shape.shape = box_shape
	chassis_shape.position.y = 0.78
	car.add_child(chassis_shape)

	var model_loaded := false
	if ResourceLoader.exists(CAR_SCENE_PATH):
		var packed_model := load(CAR_SCENE_PATH) as PackedScene
		if packed_model != null:
			imported_vehicle = packed_model.instantiate() as Node3D
			if imported_vehicle != null:
				imported_vehicle.name = "ImportedRallyVehicle"
				imported_vehicle.position = Vector3(0.0, -0.08, 0.0)
				car.add_child(imported_vehicle)
				model_loaded = true

	if not model_loaded:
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

	for x in [-1.0, 1.0]:
		for z in [-1.36, 1.36]:
			var is_front: bool = z < 0.0
			var wheel := VehicleWheel3D.new()
			wheel.position = Vector3(x, 0.05, z)
			wheel.wheel_radius = 0.49
			wheel.wheel_rest_length = 0.22
			wheel.suspension_travel = 0.27
			wheel.suspension_stiffness = 32.0
			wheel.damping_compression = 2.8
			wheel.damping_relaxation = 3.2
			wheel.wheel_friction_slip = 1.75 if is_front else 1.95
			wheel.wheel_roll_influence = 0.08
			wheel.use_as_traction = true
			wheel.use_as_steering = is_front
			car.add_child(wheel)
			physics_wheels.append(wheel)

			_add_animated_wheel_visual(wheel)
	if model_loaded and imported_vehicle != null:
		_hide_static_model_wheels(imported_vehicle)


func _add_animated_wheel_visual(wheel: VehicleWheel3D) -> void:
	var pivot := Node3D.new()
	pivot.name = "AnimatedWheelVisual"
	wheel.add_child(pivot)
	wheel_visual_pivots.append(pivot)
	var tire := MeshInstance3D.new()
	var tire_mesh := CylinderMesh.new()
	tire_mesh.top_radius = 0.47
	tire_mesh.bottom_radius = 0.47
	tire_mesh.height = 0.32
	tire_mesh.radial_segments = 28
	tire.mesh = tire_mesh
	tire.rotation_degrees.z = 90.0
	tire.material_override = _mat(Color(0.025, 0.028, 0.032), 0.96)
	pivot.add_child(tire)
	var rim := MeshInstance3D.new()
	var rim_mesh := CylinderMesh.new()
	rim_mesh.top_radius = 0.265
	rim_mesh.bottom_radius = 0.265
	rim_mesh.height = 0.335
	rim_mesh.radial_segments = 24
	rim.mesh = rim_mesh
	rim.rotation_degrees.z = 90.0
	rim.material_override = _mat(Color(0.42, 0.46, 0.49), 0.32, 0.78)
	pivot.add_child(rim)

func _hide_static_model_wheels(root: Node3D) -> void:
	var wheel_positions: Array[Vector3] = []
	for x in [-1.0, 1.0]:
		for z in [-1.36, 1.36]:
			wheel_positions.append(Vector3(x, 0.05, z))
	var stack: Array[Node] = [root]
	while not stack.is_empty():
		var node: Node = stack.pop_back()
		for child in node.get_children():
			stack.append(child)
		if node is MeshInstance3D:
			var mesh_node := node as MeshInstance3D
			var local_position := root.to_local(mesh_node.global_position)
			if mesh_node.name.begins_with("Cylinder"):
				for wheel_position in wheel_positions:
					if Vector2(local_position.x - wheel_position.x, local_position.z - wheel_position.z).length() < 0.82 and absf(local_position.y - wheel_position.y) < 0.62:
						mesh_node.visible = false
						break

func _attach_wheel_parts(root: Node3D, wheel: VehicleWheel3D, axle: String, side: String) -> void:
	var names: Array[String] = [
		"%s_%s_Tire" % [axle, side],
		"%s_%s_Alloy_Hub" % [axle, side],
		"%s_%s_Center_Cap" % [axle, side]
	]
	for spoke in range(1, 7):
		names.append("%s_%s_Spoke_%d" % [axle, side, spoke])
	for part_name in names:
		var part := _find_named_node(root, part_name)
		if part != null and part != wheel:
			part.reparent(wheel, true)

func _find_named_node(root: Node, target_name: String) -> Node3D:
	if root.name == target_name and root is Node3D:
		return root as Node3D
	for child in root.get_children():
		var found := _find_named_node(child, target_name)
		if found != null:
			return found
	return null

func _build_camera() -> void:
	camera = Camera3D.new()
	camera.name = "CinematicChaseCamera"
	camera.fov = 70.0
	camera.current = true
	var behind := car.global_transform * Vector3(0.0, 5.0, 12.5)
	add_child(camera)
	camera.global_position = behind
	camera.look_at(car.global_position + Vector3.UP * 1.15, Vector3.UP)
	camera.near = 0.12
	camera.far = 650.0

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
	_add_touch_button(controls, "◀ STEER", "steer_left")
	_add_touch_button(controls, "STEER ▶", "steer_right")
	_add_touch_button(controls, "BRAKE", "brake")
	_add_touch_button(controls, "GAS", "accelerate")

func _add_touch_button(parent: HBoxContainer, caption: String, action: String) -> void:
	var button := Button.new()
	button.text = caption
	button.custom_minimum_size = Vector2(82, 76)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_filter = Control.MOUSE_FILTER_STOP
	button.add_theme_font_size_override("font_size", 18)
	button.button_down.connect(func(): _set_touch_action(action, true))
	button.button_up.connect(func(): _set_touch_action(action, false))
	parent.add_child(button)

func _input(event: InputEvent) -> void:
	# Direct multi-touch fallback: left half steers, right half accelerates/brakes.
	if event is InputEventScreenTouch:
		if event.pressed:
			active_screen_touches[event.index] = _touch_action_at(event.position)
		else:
			active_screen_touches.erase(event.index)
		_refresh_screen_touch_actions()
	elif event is InputEventScreenDrag:
		if active_screen_touches.has(event.index):
			active_screen_touches[event.index] = _touch_action_at(event.position)
			_refresh_screen_touch_actions()

func _touch_action_at(point: Vector2) -> String:
	var size := get_viewport().get_visible_rect().size
	if point.x < size.x * 0.5:
		return "steer_left" if point.x < size.x * 0.25 else "steer_right"
	return "brake" if point.x < size.x * 0.75 else "accelerate"

func _refresh_screen_touch_actions() -> void:
	touch_left = active_screen_touches.values().has("steer_left")
	touch_right = active_screen_touches.values().has("steer_right")
	touch_brake = active_screen_touches.values().has("brake")
	touch_gas = active_screen_touches.values().has("accelerate")

func _set_touch_action(action: String, pressed: bool) -> void:
	match action:
		"accelerate": touch_gas = pressed
		"brake": touch_brake = pressed
		"steer_left": touch_left = pressed
		"steer_right": touch_right = pressed

func _physics_process(delta: float) -> void:
	if not is_instance_valid(car):
		return
	var gas := Input.is_action_pressed("accelerate") or touch_gas
	var braking := Input.is_action_pressed("brake") or touch_brake
	var left := Input.is_action_pressed("steer_left") or touch_left
	var right := Input.is_action_pressed("steer_right") or touch_right
	var forward_speed := car.linear_velocity.dot(-car.global_transform.basis.z)
	var speed_ratio := clampf(absf(forward_speed) / 42.0, 0.0, 1.0)
	var steering_limit := lerpf(0.38, 0.16, speed_ratio)
	var steer_input := float(right) - float(left)
	smoothed_steering = move_toward(smoothed_steering, steer_input, delta * 3.8)
	car.steering = smoothed_steering * steering_limit
	smoothed_throttle = move_toward(smoothed_throttle, 1.0 if gas else 0.0, delta * (2.2 if gas else 4.5))
	car.engine_force = MAX_ENGINE_FORCE * smoothed_throttle
	car.brake = MAX_BRAKE_FORCE if braking else (2.0 if smoothed_throttle < 0.05 else 0.0)
	if Input.is_action_pressed("handbrake"):
		car.brake = 72.0

func _process(delta: float) -> void:
	if not is_instance_valid(car):
		return
	race_time += delta
	var forward_speed := absf(car.linear_velocity.dot(-car.global_transform.basis.z))
	speed_label.text = "%03d KM/H" % int(forward_speed * 3.6)
	for i in range(mini(physics_wheels.size(), wheel_visual_pivots.size())):
		var rpm := physics_wheels[i].get_rpm()
		wheel_visual_pivots[i].rotate_x(-rpm * TAU / 60.0 * delta)
	timer_label.text = "%02d:%02d" % [int(race_time) / 60, int(race_time) % 60]

	var t := _nearest_track_progress(car.global_position)
	var nearest_point := _track_point(t)
	var lateral_distance := Vector2(car.global_position.x - nearest_point.x, car.global_position.z - nearest_point.z).length()
	recovery_cooldown = maxf(0.0, recovery_cooldown - delta)
	if lateral_distance > TRACK_WIDTH * 0.5 + 8.0 or car.global_position.y < -10.0:
		off_track_time += delta
	else:
		off_track_time = 0.0
	if off_track_time > 2.0 and recovery_cooldown <= 0.0:
		_recover_car(t)
		off_track_time = 0.0
		recovery_cooldown = 1.5
	if t < last_progress - 0.65 and race_time > 4.0:
		lap += 1
		lap_label.text = "LAP %d / 3" % mini(lap, 3)
		if lap > 3:
			lap = 1
			race_time = 0.0
			car.global_position = _track_point(0.0) + Vector3.UP * 0.72
			var reset_tangent := _track_tangent(0.0)
			car.global_rotation.y = atan2(-reset_tangent.x, -reset_tangent.z)
			car.linear_velocity = Vector3.ZERO
			car.angular_velocity = Vector3.ZERO
	last_progress = t

	var target := car.global_transform * Vector3(0.0, 5.2, 13.2)
	var look_target := car.global_position + Vector3.UP * 1.15
	camera.global_position = camera.global_position.lerp(target, 1.0 - exp(-delta * 3.2))
	camera.look_at(look_target, Vector3.UP)
	camera.fov = lerpf(68.0, 78.0, clampf(forward_speed / 42.0, 0.0, 1.0))

func _recover_car(progress: float) -> void:
	var point := _track_point(progress)
	var tangent := _track_tangent(progress)
	car.global_position = point + Vector3.UP * 0.95
	car.global_rotation = Vector3(0.0, atan2(-tangent.x, -tangent.z), 0.0)
	car.linear_velocity = Vector3.ZERO
	car.angular_velocity = Vector3.ZERO
	car.sleeping = false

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

func _surface_mat(color: Color, roughness: float, noise_frequency: float, metalness: float = 0.0) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	material.metallic = metalness
	material.uv1_scale = Vector3(18.0, 18.0, 1.0)
	var albedo_noise := FastNoiseLite.new()
	albedo_noise.noise_type = FastNoiseLite.TYPE_SIMPLEX
	albedo_noise.frequency = noise_frequency
	albedo_noise.fractal_octaves = 3
	var albedo_texture := NoiseTexture2D.new()
	albedo_texture.noise = albedo_noise
	albedo_texture.width = 256
	albedo_texture.height = 256
	albedo_texture.seamless = true
	material.albedo_texture = albedo_texture
	var normal_noise := FastNoiseLite.new()
	normal_noise.noise_type = FastNoiseLite.TYPE_SIMPLEX
	normal_noise.frequency = noise_frequency * 1.8
	normal_noise.fractal_octaves = 4
	var normal_texture := NoiseTexture2D.new()
	normal_texture.noise = normal_noise
	normal_texture.width = 256
	normal_texture.height = 256
	normal_texture.seamless = true
	normal_texture.as_normal_map = true
	normal_texture.bump_strength = 0.22
	material.normal_enabled = true
	material.normal_texture = normal_texture
	return material

func _mat(color: Color, roughness: float, metalness: float = 0.0) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	material.metallic = metalness
	return material
