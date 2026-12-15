// Templates for the "Add" menu (Shift+A).
// {x} and {z} are replaced by the spot the camera is looking at.
(function (root) {
  const TEMPLATES = [
    { group: 'Shapes', icon: '■', name: 'Cube', code: 'cube size 1 at {x} 0.5 {z}' },
    { group: 'Shapes', icon: '▬', name: 'Box', code: 'box width 2 height 1 depth 1 at {x} 0.5 {z}' },
    { group: 'Shapes', icon: '●', name: 'Sphere', code: 'sphere radius 0.5 at {x} 0.5 {z}' },
    { group: 'Shapes', icon: '▮', name: 'Cylinder', code: 'cylinder radius 0.5 height 1 at {x} 0.5 {z}' },
    { group: 'Shapes', icon: '▲', name: 'Cone', code: 'cone radius 0.5 height 1 at {x} 0.5 {z}' },
    { group: 'Shapes', icon: '◭', name: 'Pyramid', code: 'pyramid width 1 height 1 at {x} 0.5 {z}' },
    { group: 'Shapes', icon: '◎', name: 'Torus', code: 'torus radius 0.6 tube 0.15 at {x} 0.15 {z}' },
    { group: 'Shapes', icon: '⬭', name: 'Capsule', code: 'capsule radius 0.3 height 1.2 at {x} 0.6 {z}' },
    { group: 'Shapes', icon: '◆', name: 'Gem', code: 'gem radius 0.5 at {x} 0.5 {z} material shiny' },
    { group: 'Shapes', icon: '▭', name: 'Ground', code: 'plane width 4 depth 4 at {x} 0 {z}' },
    { group: 'Shapes', icon: 'T', name: 'Text', code: 'text "Hello" size 0.8 at {x} 0.5 {z}' },

    { group: 'Building blocks', icon: '▣', name: 'Group', code: 'group at {x} 0 {z}\n  cube size 1 at 0 0.5 0\n  sphere radius 0.4 at 0 1.4 0\nend' },
    { group: 'Building blocks', icon: '⁂', name: 'Copies in a circle', code: 'group at {x} 0 {z}\n  array 8 rotate 45\n    cube size 0.4 at 1.5 0.2 0\n  end\nend' },
    { group: 'Building blocks', icon: '⋯', name: 'Copies in a row', code: 'array 5 at 1.2 0 0\n  cube size 1 at {x} 0.5 {z}\nend' },
    { group: 'Building blocks', icon: '↻', name: 'Loop', code: 'repeat 5 as i\n  cube size 0.8 at ({x} + i) 0.4 {z} color hsl(i * 60)\nend' },
    { group: 'Building blocks', icon: '⇋', name: 'Mirror', code: 'group at {x} 0 {z}\n  mirror x\n    sphere radius 0.4 at 1 0.4 0\n  end\nend' },
    { group: 'Building blocks', icon: '⊖', name: 'Drill a hole', code: 'group at {x} 0 {z}\n  subtract\n    cube size 2 at 0 1 0\n    cylinder radius 0.6 height 3 at 0 1 0\n  end\nend' },
    { group: 'Building blocks', icon: '⊕', name: 'Merge', code: 'group at {x} 0 {z}\n  union\n    cube size 1.4 at 0 0.7 0 round 0.1\n    sphere radius 0.9 at 0 0.7 0\n  end\nend' },

    { group: 'From points', icon: '⚱', name: 'Vase (lathe)', code: 'lathe at {x} 0 {z} color teal material shiny\n  point 0 0\n  point 0.6 0\n  point 0.8 0.6\n  point 0.4 1.4\n  point 0.5 1.8\nend' },
    { group: 'From points', icon: '★', name: 'Star (extrude)', code: 'extrude depth 0.3 at {x} 0.15 {z} rotate 90 0 0 color gold\n  repeat 10 as i\n    let r = if(i % 2 == 0, 1, 0.45)\n    point (cos(i * 36) * r) (sin(i * 36) * r)\n  end\nend' },
    { group: 'From points', icon: '〰', name: 'Pipe (spiral)', code: 'pipe radius 0.08 at {x} 0 {z} color orange\n  repeat 60 as i\n    point (cos(i * 12) * 1) (i * 0.04) (sin(i * 12) * 1)\n  end\nend' },
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = TEMPLATES;
  else root.CLAY_TEMPLATES = TEMPLATES;
})(typeof window !== 'undefined' ? window : globalThis);
