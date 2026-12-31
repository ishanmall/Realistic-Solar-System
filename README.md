# Realistic Solar System – Interactive 3D Space & Astrophysics Simulator

An interactive 3D space visualization project built with **Three.js, React, and Vite**. Explore the Solar System, observe planetary orbital motion, visualize the Milky Way, and explore a rotating Kerr black hole in a real-time 3D environment.

The project combines 3D graphics, orbital mechanics, astrophysical calculations, procedural space environments, and interactive simulation controls.

## 🌌 Live Demo

**[Explore the Realistic Solar System](https://realistic-solar-system.web.app/)**

## 🚀 Features

### 1. Interactive Solar System

- 3D visualization of the Sun and planets.
- Includes Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, and Neptune.
- Includes dwarf planets and trans-Neptunian objects such as Pluto, Ceres, Eris, Haumea, Makemake, Sedna, and others.
- Planetary rotation and orbital movement.
- Elliptical orbits using orbital parameters.
- Visual representation of planetary distances and positions.
- Saturn's planetary rings.
- Interactive camera navigation and object tracking.
- Planetary labels and orbit visibility controls.

### 2. Asteroid and Outer Solar System Visualization

- Main asteroid belt.
- Jupiter Trojan asteroid populations.
- Kuiper Belt objects.
- Scattered outer Solar System objects.
- Procedurally generated Oort Cloud visualization.
- Large-scale particle-based rendering.

### 3. Helical Motion Through the Milky Way

Explore the movement of the Solar System through the Milky Way.

- Visualizes the Sun's galactic orbital motion.
- Combines vertical oscillation and radial epicyclic movement.
- Demonstrates the Solar System's movement relative to the galactic environment.
- Uses a simplified galactic dynamics model.

### 4. Milky Way Galaxy

- Interactive 3D Milky Way visualization.
- Galactic disk and central bulge representation.
- Procedural star distribution.
- Galactic rotation model.
- Bulge, disk, and dark matter halo contributions.
- Galactic position and velocity telemetry.

### 5. Kerr Rotating Black Hole – Sagittarius A*

A dedicated visualization of a rotating black hole based on the Kerr black-hole model.

- Visualization of Sagittarius A*, the supermassive black hole at the center of the Milky Way.
- Adjustable dimensionless spin parameter.
- Event horizon calculations.
- Inner and outer horizon metrics.
- Ergosphere representation.
- Innermost Stable Circular Orbit (ISCO).
- Photon sphere calculations.
- Frame-dragging angular velocity.
- Horizon rotation period.
- Accretion efficiency calculations.

### 6. Astrophysics Telemetry

The simulator displays dynamically calculated scientific information depending on the selected scene.

**Planetary telemetry:**
- Heliocentric distance (AU).
- Orbital velocity.
- True anomaly.
- Orbital period.
- Specific orbital energy.
- General relativistic perihelion precession.
- Hill sphere radius.
- Solar irradiance.
- Estimated equilibrium temperature.
- Gravitational time dilation estimate.

**Galactic telemetry:**
- Galactocentric radius.
- Galactic midplane height.
- Total rotation velocity.
- Disk and dark matter halo velocity contributions.
- Galactic orbital progress.

**Black-hole telemetry:**
- Gravitational radius.
- Event horizon radius.
- Cauchy horizon.
- Ergosphere.
- ISCO radius.
- Photon sphere.
- Frame-dragging angular velocity.
- Horizon spin period.
- Accretion efficiency.

## 🎮 Interactive Controls

| Control | Function |
|---|---|
| Solar System | Opens the planetary system simulation |
| Helical Motion | Displays the Solar System's galactic motion |
| Milky Way | Opens the galaxy visualization |
| Black Hole (Sgr A*) | Opens the rotating black-hole scene |
| Camera Drag | Rotate the 3D camera |
| Scroll / Pinch | Zoom in and out |
| Follow Body | Select a planetary object or the Sun to follow |
| Play / Pause | Control simulation progression |
| Reset | Reset the current simulation view |
| Speed Slider | Adjust simulation speed, including reverse progression |
| Kerr Spin Slider | Adjust the black-hole spin parameter |
| Orbits | Toggle planetary orbit visibility |
| Belts | Toggle asteroid and outer-system structures |
| Labels | Toggle object labels |

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| JavaScript (ES Modules) | Application logic and simulation calculations |
| React 19 | UI and application state |
| Three.js | Real-time 3D rendering |
| WebGL | Hardware-accelerated graphics |
| Vite | Development server and production build |
| OrbitControls | Interactive camera navigation |
| GLTFLoader | 3D model loading |
| DRACOLoader | Compressed 3D model decoding |
| CSS2DRenderer | 3D object labels |
| UnrealBloomPass | Bloom and visual post-processing |
| Firebase Hosting | Web application deployment |

## 🧮 Scientific and Mathematical Concepts

The project incorporates several mathematical and astrophysical concepts:

- Keplerian orbital mechanics.
- Elliptical orbital trajectories.
- Kepler's equation and iterative numerical solving.
- Orbital velocity using the vis-viva equation.
- Gaussian gravitational constant.
- Hill sphere approximation.
- Solar irradiance and Stefan–Boltzmann equilibrium temperature estimation.
- Gravitational time dilation approximation.
- General relativistic perihelion precession.
- Galactic rotation curves.
- Bulge, disk, and NFW dark matter halo modelling.
- Kerr black-hole geometry and spin-dependent metrics.
- Event horizon and ISCO calculations.

**Note:** The project uses scientifically motivated equations and numerical models alongside visualization-specific scaling and rendering approximations. It is an educational visualization, not a full relativistic or precision astronomical simulation.

## 📁 Project Structure

```text
Realistic-Solar-System/
│
├── public/
│   └── 3D models and static assets
│
├── src/
│   ├── assets/
│   │
│   ├── App.jsx
│   │   ├── Astrophysics calculations
│   │   ├── Planetary orbital mechanics
│   │   ├── Solar System scene
│   │   ├── Asteroid and Kuiper belts
│   │   ├── Milky Way simulation
│   │   ├── Helical galactic motion
│   │   ├── Kerr black-hole scene
│   │   └── Interactive controls and telemetry
│   │
│   ├── App.css
│   ├── index.css
│   └── main.jsx
│
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
├── firebase.json
└── README.md
```

## 💻 Run Locally

### Prerequisites

- Node.js
- npm
- A modern browser with WebGL support

### Installation

Clone the repository:

```bash
git clone https://github.com/ishanmall/Realistic-Solar-System.git
```

Navigate into the project:

```bash
cd Realistic-Solar-System
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Create a production build:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## 🎯 Project Objective

The objective of this project is to create an interactive 3D astronomical environment that brings together planetary motion, galactic dynamics, and black-hole physics in a single browser-based application.

It aims to make complex astronomical structures and mathematical concepts easier to explore through real-time visualization, interactive camera controls, simulation parameters, and dynamically calculated telemetry.

## 👨‍💻 Developer

**Ishan Mall**

Independent Developer | Android & Web Application Development | 3D Interactive Experiences

- **GitHub:** https://github.com/ishanmall
- **Repository:** https://github.com/ishanmall/Realistic-Solar-System
- **Portfolio:** https://portfolio-b1973.web.app/

---

*Built with React, Three.js, JavaScript, and an interest in astronomy, astrophysics, mathematics, and interactive 3D development.*
