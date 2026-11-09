-- Seed initial categories for the Traffic Issue Reporter
INSERT INTO categories (name, description) VALUES
('Pothole', 'Potholes, cracks, and structural damage on the road surface.'),
('Accident', 'Road traffic accidents and collisions.'),
('Traffic Jam', 'Congestion, slow-moving traffic, or gridlocks.'),
('Illegal Parking', 'Vehicles parked in no-parking zones, sidewalks, or blocking roads.'),
('Broken Traffic Signal', 'Malfunctioning or dark traffic lights and signals.'),
('Road Blockage', 'Fallen trees, debris, construction barriers, or other obstructions blocking lanes.'),
('Other', 'Other road and traffic-related issues not fitting the above categories.')
ON CONFLICT (name) DO NOTHING;
