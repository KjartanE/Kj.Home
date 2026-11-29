import type { Geometry, Point } from "../Geometry";
import type { StepConfig } from "../SceneSteps";

const halfPi = Math.PI / 2;
const thirdPi = Math.PI / 3;
const sixthPi = Math.PI / 6;
const DEGREE = Math.PI / 180;
const PHI = (1 + Math.sqrt(5)) / 2;

/** The point `radius` out from the centre at `degrees`, turning clockwise on the Stage from 3 o'clock. */
function polar(radius: number, degrees: number): Point {
  return { x: radius * Math.cos(degrees * DEGREE), z: radius * Math.sin(degrees * DEGREE) };
}

/** The polar grid's rings lie every 2.5, out to 10. */
const RING = 2.5;
/** The compass's usual opening: two rings. */
const R = 2 * RING;
const CENTRE: Point = { x: 0, z: 0 };

/** Where ring `ring` (1 to 4) crosses the grid's direction `direction` (0 to 5, clockwise from 4 o'clock). */
function gridPoint(ring: number, direction: number): Point {
  return polar(ring * RING, 30 + 60 * direction);
}

/** Ring `ring`'s six grid points, clockwise from 4 o'clock. */
function gridRing(ring: number): Point[] {
  return Array.from({ length: 6 }, (_, direction) => gridPoint(ring, direction));
}

/** Joins each point to the next, round to the first. */
function polygon(geometry: Geometry, corners: Point[], options?: { dashed?: boolean }): void {
  corners.forEach((corner, i) => geometry.createLine(corner, corners[(i + 1) % corners.length], options));
}

/** The vesica's compass points, a ring either side of the centre, and where its two circles cross. */
const A: Point = { x: -RING, z: 0 };
const B: Point = { x: RING, z: 0 };
const ABOVE: Point = { x: 0, z: -RING * Math.sqrt(3) };
const BELOW: Point = { x: 0, z: RING * Math.sqrt(3) };

/** The vesica's two circles, each through the other's centre, faint under what is built on them. */
function vesicaCircles(geometry: Geometry): void {
  geometry.createCircle(A, R, { faint: true, dot: true });
  geometry.createCircle(B, R, { faint: true, dot: true });
}

/** The centre and the six points of ring 2: seven circles of radius 2.5 on them just touch. */
const SEVEN = [CENTRE, ...gridRing(2)];
/** Six more on ring 4, along the same lines. */
const THIRTEEN = [...SEVEN, ...gridRing(4)];

/** The five-fold solids' outline: a decagon on the outer ring, a corner at 12 o'clock. */
const DECAGON = Array.from({ length: 10 }, (_, k) => polar(4 * RING, 270 + 36 * k));

/**
 * The construction's steps, in order. Each note is at most 90 characters and names its source where that's a
 * text; the sources' links are beside it.
 */
export const GeometrySteps: StepConfig[] = [
  {
    name: "one circle",
    // https://www.maths.tcd.ie/~dwilkins/Euclid/Elements_Heath1908/BookI/EuclidElementsBk01Postulates_Heath1908.php
    // https://mathcs.clarku.edu/~djoyce/java/elements/bookI/post3.html
    note: "Euclid’s Elements, Postulate 3: “To describe a circle with any centre and distance.”",
    setupGeometry: (geometry) => {
      geometry.createCircle(CENTRE, R, { dot: true });
    }
  },
  {
    name: "vesica piscis",
    // The OED's first edition quotes T. Kerrich, 1809: https://wehd.com/100/Vesica.html
    // https://www.encyclopedia.com/literature-and-arts/art-and-architecture/architecture/vesica-piscis
    // https://sites.pitt.edu/~medart/menuglossary/mandorla.htm
    // https://www.londonmuseum.org.uk/collections/v/object-29756/seal-of-alice-of-bassishaw/
    note: "Latin “fish’s bladder”, in English by 1809. The pointed oval of mandorlas and seals.",
    setupGeometry: (geometry) => {
      vesicaCircles(geometry);
      // The lens: each circle's arc inside the other, through the other's centre
      geometry.createArc(A, R, -thirdPi, thirdPi);
      geometry.createArc(B, R, 2 * thirdPi, 4 * thirdPi);
    }
  },
  {
    name: "equilateral triangle",
    // https://mathcs.clarku.edu/~djoyce/java/elements/bookI/propI1.html
    note: "Elements I.1, the first proposition: an equilateral triangle on a line, from two circles.",
    setupGeometry: (geometry) => {
      vesicaCircles(geometry);
      geometry.createPoint(ABOVE);
      geometry.createPoint(BELOW);
      // Both triangles on AB, one to each crossing of the circles
      geometry.createLine(A, B);
      for (const apex of [ABOVE, BELOW]) {
        geometry.createLine(A, apex);
        geometry.createLine(B, apex);
      }
    }
  },
  {
    name: "perpendicular bisector",
    // https://mathcs.clarku.edu/~djoyce/java/elements/bookI/propI10.html
    // Heath's commentary on I.10, after Proclus:
    // https://www.maths.tcd.ie/~dwilkins/Euclid/Euclid_HeathCommentaries/EuclidElements_HeathCommentary_ElementsBk1Prop10_DraftTranscription.pdf
    note: "Halving a line, Elements I.10. Apollonius did it with two circles and this line (Proclus).",
    setupGeometry: (geometry) => {
      vesicaCircles(geometry);
      geometry.createPoint(ABOVE);
      geometry.createPoint(BELOW);
      geometry.createLine(A, B);
      geometry.createLine(ABOVE, BELOW);
    }
  },
  {
    name: "triquetra",
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.04.0059:entry=triquetrus
    // Petrie 1845, p. 323: https://archive.org/details/ecclesiasticalar00petruoft
    // Allen 1883, p. 213: https://journals.socantscot.org/index.php/psas/article/download/6055/6025/6014
    // https://commons.wikimedia.org/wiki/File:Penny_(Triqueta_and_Raven_Banner)_of_Amlaib_Cuaran.png
    // https://spink.com/lot/16019000127
    note: "Latin “three-cornered”. Knot of Insular art and Viking coins; Trinity meaning unproven.",
    setupGeometry: (geometry) => {
      // Three circles centred on the first ring at 6, 10 and 2 o'clock, each through the other two centres
      const radius = RING * Math.sqrt(3);
      for (const direction of [1, 3, 5]) {
        const degrees = 30 + 60 * direction;
        const centre = polar(RING, degrees);
        geometry.createCircle(centre, radius, { faint: true, dot: true });
        // The knot keeps the half of each circle inside the other two, facing the middle: "the outer portions
        // being removed" (Allen 1883). Its three tips land on ring 2.
        const middle = (degrees + 180) * DEGREE;
        geometry.createArc(centre, radius, middle - halfPi, middle + halfPi);
      }
    }
  },
  {
    name: "6 circles on a circle",
    // https://mathcs.clarku.edu/~djoyce/java/elements/bookIV/propIV15.html
    // The New Age name, in Melchizedek 1999: https://openlibrary.org/books/OL8717456M
    note: "The radius steps six times round a circle (Elements IV.15). New Age name: Seed of Life.",
    setupGeometry: (geometry) => {
      geometry.createCircle(CENTRE, R);
      for (let i = 0; i < 6; i++) {
        geometry.createCircle(polar(R, 60 * i), R);
      }
    }
  },
  {
    name: "hexafoil",
    // https://web.archive.org/web/20241231173553/https://historicengland.org.uk/whats-new/features/discovering-witches-marks/what-are-witches-marks/
    // https://museum.wales/collections/online/object/d9bf6864-2a4d-3847-9fe9-156a2afeea51
    // https://museum.wales/collections/online/object/700d75de-3842-3c53-82bb-9d27d6dbefe9
    note: "On Roman stones; later the “daisy wheel”, cut by doors and hearths, likely as protection.",
    setupGeometry: (geometry) => {
      geometry.createCircle(CENTRE, R);
      for (let i = 0; i < 6; i++) {
        const centre = polar(R, 60 * i);
        geometry.createCircle(centre, R, { faint: true });
        // The circle's arc inside the first one, from one neighbour's centre through the middle to the other's
        geometry.createArc(centre, R, (60 * i + 120) * DEGREE, (60 * i + 240) * DEGREE);
      }
    }
  },
  {
    name: "12 circles on a circle",
    // No history found: plain geometry.
    note: "Twelve centres 30° apart make a dodecagon; every circle passes through the middle.",
    setupGeometry: (geometry) => {
      geometry.createCircle(CENTRE, R);
      geometry.createCircle(CENTRE, 2 * R);
      for (let i = 0; i < 12; i++) {
        geometry.createCircle(polar(R, 30 * i), R);
      }
    }
  },
  {
    name: "48 circles on a circle",
    // No history found: plain geometry.
    note: "Forty-eight circles through one point; their outer edge is a circle twice their radius.",
    setupGeometry: (geometry) => {
      geometry.createCircle(CENTRE, 2 * R);
      for (let i = 0; i < 48; i++) {
        geometry.createCircle(polar(R, 7.5 * i), R);
      }
    }
  },
  {
    name: "19 circles",
    // https://collections.louvre.fr/en/ark:/53355/cl010144627
    // https://archeologie.culture.gouv.fr/khorsabad/en/media/view/9205
    // The New Age name, in Melchizedek 1999: https://openlibrary.org/books/OL8717456M
    note: "Its pattern is on an Assyrian threshold, 7th c. BC (Louvre). New Age name: Flower of Life.",
    setupGeometry: (geometry) => {
      const radius = RING;
      const xOffset = Math.sqrt(3) * radius;

      geometry.createCircle(CENTRE, radius);
      // A double border
      geometry.createCircle(CENTRE, 3 * RING);
      geometry.createCircle(CENTRE, 3.1 * RING);

      // The circles centred a ring and two rings out on the grid's lines, and the six between them
      for (const centre of [...gridRing(1), ...gridRing(2)]) {
        geometry.createCircle(centre, radius);
      }
      const between = [
        { x: xOffset, z: 0 },
        { x: -xOffset, z: 0 },
        { x: xOffset / 2, z: (radius * 3) / 2 },
        { x: xOffset / 2, z: (-radius * 3) / 2 },
        { x: -xOffset / 2, z: (radius * 3) / 2 },
        { x: -xOffset / 2, z: (-radius * 3) / 2 }
      ];
      for (const centre of between) {
        geometry.createCircle(centre, radius);
      }

      // The next circles out, only as far as the petals they close inside the border
      const arcs: { position: Point; angles: [number, number] }[] = [
        {
          position: { x: (xOffset * 3) / 2, z: (xOffset * Math.sqrt(3)) / 2 },
          angles: [Math.PI * 2 - halfPi, thirdPi + sixthPi * 3]
        },
        {
          position: { x: (xOffset * 3) / 2, z: -(xOffset * Math.sqrt(3)) / 2 },
          angles: [-Math.PI * 2 + halfPi, -thirdPi - halfPi]
        },
        {
          position: { x: -(xOffset * 3) / 2, z: -(xOffset * Math.sqrt(3)) / 2 },
          angles: [-Math.PI - halfPi, -Math.PI * 2 - sixthPi]
        },
        {
          position: { x: -(xOffset * 3) / 2, z: (xOffset * Math.sqrt(3)) / 2 },
          angles: [Math.PI + halfPi, Math.PI * 2 + sixthPi]
        },
        { position: { x: -(xOffset * 3) / 2, z: radius / 2 }, angles: [halfPi, -halfPi] },
        { position: { x: -(xOffset * 3) / 2, z: -radius / 2 }, angles: [halfPi, -halfPi] },
        { position: { x: (xOffset * 3) / 2, z: radius / 2 }, angles: [halfPi, halfPi + Math.PI] },
        { position: { x: (xOffset * 3) / 2, z: -radius / 2 }, angles: [halfPi, halfPi + Math.PI] },
        { position: { x: 0, z: radius * 3 }, angles: [-sixthPi, -Math.PI + sixthPi] },
        { position: { x: 0, z: -radius * 3 }, angles: [sixthPi, Math.PI - sixthPi] },
        { position: { x: xOffset / 2, z: radius * 3 - radius / 2 }, angles: [-sixthPi, -Math.PI - sixthPi] },
        { position: { x: xOffset / 2, z: -radius * 3 + radius / 2 }, angles: [sixthPi, Math.PI + sixthPi] },
        { position: { x: -xOffset / 2, z: radius * 3 - radius / 2 }, angles: [sixthPi, -Math.PI + sixthPi] },
        { position: { x: -xOffset / 2, z: -radius * 3 + radius / 2 }, angles: [-sixthPi, Math.PI - sixthPi] },
        { position: { x: xOffset, z: radius * 2 }, angles: [-sixthPi, -Math.PI - sixthPi] },
        { position: { x: xOffset, z: -radius * 2 }, angles: [sixthPi, Math.PI + sixthPi] },
        { position: { x: -xOffset, z: radius * 2 }, angles: [sixthPi, -Math.PI + sixthPi] },
        { position: { x: -xOffset, z: -radius * 2 }, angles: [-sixthPi, Math.PI - sixthPi] },
        { position: { x: -xOffset * 2, z: 0 }, angles: [-sixthPi, sixthPi] },
        { position: { x: -xOffset * 2, z: radius }, angles: [-sixthPi, sixthPi] },
        { position: { x: -xOffset * 2, z: -radius }, angles: [-sixthPi, sixthPi] },
        { position: { x: xOffset * 2, z: 0 }, angles: [Math.PI + sixthPi, Math.PI - sixthPi] },
        { position: { x: xOffset * 2, z: radius }, angles: [Math.PI + sixthPi, Math.PI - sixthPi] },
        { position: { x: xOffset * 2, z: -radius }, angles: [Math.PI + sixthPi, Math.PI - sixthPi] },
        { position: { x: xOffset * 1.5, z: radius * 2.5 }, angles: [Math.PI + sixthPi, Math.PI + sixthPi * 3] },
        { position: { x: xOffset, z: radius * 3 }, angles: [Math.PI + sixthPi, Math.PI + sixthPi * 3] },
        { position: { x: xOffset * 0.5, z: radius * 3.5 }, angles: [Math.PI + sixthPi, Math.PI + sixthPi * 3] },
        { position: { x: -xOffset * 1.5, z: radius * 2.5 }, angles: [Math.PI * 1.5, Math.PI * 2 - sixthPi] },
        { position: { x: -xOffset, z: radius * 3 }, angles: [Math.PI * 1.5, Math.PI * 2 - sixthPi] },
        { position: { x: -xOffset * 0.5, z: radius * 3.5 }, angles: [Math.PI * 1.5, Math.PI * 2 - sixthPi] },
        { position: { x: -xOffset * 1.5, z: -radius * 2.5 }, angles: [Math.PI * 2 + sixthPi, Math.PI * 2 + halfPi] },
        { position: { x: -xOffset, z: -radius * 3 }, angles: [Math.PI * 2 + sixthPi, Math.PI * 2 + halfPi] },
        { position: { x: -xOffset * 0.5, z: -radius * 3.5 }, angles: [Math.PI * 2 + sixthPi, Math.PI * 2 + halfPi] },
        { position: { x: xOffset * 1.5, z: -radius * 2.5 }, angles: [Math.PI * 2.5, Math.PI * 2.5 + thirdPi] },
        { position: { x: xOffset, z: -radius * 3 }, angles: [Math.PI * 2.5, Math.PI * 2.5 + thirdPi] },
        { position: { x: xOffset * 0.5, z: -radius * 3.5 }, angles: [Math.PI * 2.5, Math.PI * 2.5 + thirdPi] }
      ];
      for (const { position, angles } of arcs) {
        geometry.createArc(position, radius, angles[0], angles[1]);
      }
    }
  },
  {
    name: "7 circles",
    // Kepler, Strena seu de nive sexangula (1611):
    // https://www.uni-regensburg.de/bibliothek/ub/veranstaltungen/virtuelle-ausstellungen/schnee/kristalliner-schnee/johannes-kepler
    note: "Six equal circles fit round one, touching. Kepler (1611) took this as the densest packing.",
    setupGeometry: (geometry) => {
      for (const centre of SEVEN) {
        geometry.createCircle(centre, RING);
      }
    }
  },
  {
    name: "13 circles",
    // The New Age name, in Melchizedek 1999: https://openlibrary.org/books/OL8717456M
    note: "13 circles from the hexagonal packing. New Age name: Fruit of Life.",
    setupGeometry: (geometry) => {
      for (const centre of THIRTEEN) {
        geometry.createCircle(centre, RING);
      }
    }
  },
  {
    name: "13 centres joined",
    // https://www.sefaria.org/Chagigah.15a
    // https://www.jewishencyclopedia.com/articles/10736-metatron
    // The New Age name, in Melchizedek 1999: https://openlibrary.org/books/OL8717456M
    note: "All 78 pairs joined. New Age name: Metatron’s Cube, after a Talmudic angel (Hagigah 15a).",
    setupGeometry: (geometry) => {
      for (const centre of THIRTEEN) {
        geometry.createCircle(centre, RING, { faint: true });
      }
      THIRTEEN.forEach((from, i) => {
        for (const to of THIRTEEN.slice(i + 1)) {
          geometry.createLine(from, to);
        }
      });
    }
  },
  {
    name: "tetrahedron",
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0180:text=Tim.:section=56a
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0180:text=Tim.:section=56b
    note: "Plato made fire of it, the sharpest and lightest of his solids (Timaeus 56a–b).",
    setupGeometry: (geometry) => {
      // Seen corner-on, its near corner over the centre and the far face on the outer ring, pointing up: every
      // edge has a face toward us
      const base = [0, 2, 4].map((direction) => gridPoint(4, direction));
      for (const corner of base) {
        geometry.createLine(CENTRE, corner);
      }
      polygon(geometry, base);
    }
  },
  {
    name: "cube",
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0180:text=Tim.:section=55d
    // https://mathshistory.st-andrews.ac.uk/Biographies/Kepler/
    // https://www.lindahall.org/about/news/scientist-of-the-day/johannes-kepler-2/
    note: "Plato’s earth (Timaeus 55d). Kepler set it between Saturn and Jupiter, outermost (1596).",
    setupGeometry: (geometry) => {
      // Seen corner-on: its outline a hexagon on the outer ring, the near and far corners both over the centre
      const outline = gridRing(4);
      polygon(geometry, outline);
      // The near corner's edges, down and up to either side; the far corner's, hidden, between them
      for (const direction of [1, 3, 5]) {
        geometry.createLine(CENTRE, outline[direction]);
      }
      for (const direction of [0, 2, 4]) {
        geometry.createLine(CENTRE, outline[direction], { dashed: true });
      }
    }
  },
  {
    name: "octahedron",
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0180:text=Tim.:section=56a
    // https://mathshistory.st-andrews.ac.uk/Biographies/Theaetetus/
    // Heath 1921, vol. I p. 212: https://goobi.tib.eu/viewer/fulltext/1004477643/233
    note: "Plato’s air (Timaeus 56a). An old note to Elements XIII credits it to Theaetetus.",
    setupGeometry: (geometry) => {
      // Seen face-on: its outline a hexagon on the outer ring, the near face pointing up, the far one down
      const outline = gridRing(4);
      polygon(geometry, outline);
      polygon(
        geometry,
        [0, 2, 4].map((direction) => outline[direction])
      );
      polygon(
        geometry,
        [1, 3, 5].map((direction) => outline[direction]),
        { dashed: true }
      );
    }
  },
  {
    name: "icosahedron",
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0180:text=Tim.:section=56a
    // The golden ratio: its corners are (0, ±1, ±φ) and their cyclic shifts, and a hexagonal grid has none of φ.
    note: "Plato’s water (Timaeus 56a). It needs the golden ratio, which this grid can’t give.",
    setupGeometry: (geometry) => {
      // Seen corner-on down a five-fold axis: the near and far corners over the centre, the other ten on a
      // decagon. The near corner's five neighbours make a pentagon pointing up; the far corner's, hidden, one
      // pointing down.
      polygon(geometry, DECAGON);
      for (let k = 0; k < 10; k++) {
        const hidden = k % 2 === 1;
        geometry.createLine(CENTRE, DECAGON[k], { dashed: hidden });
        geometry.createLine(DECAGON[k], DECAGON[(k + 2) % 10], { dashed: hidden });
      }
    }
  },
  {
    name: "dodecahedron",
    // http://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0180:text=Tim.:section=55c
    // https://mathcs.clarku.edu/~djoyce/java/elements/bookXIII/propXIII18.html
    note: "Plato’s fifth, used “for the Universe” (Timaeus 55c). Elements XIII ends: only five exist.",
    setupGeometry: (geometry) => {
      // Seen face-on down a five-fold axis: the near face a pentagon pointing up, its corners 1/φ of the way out
      // to the decagon outline, each joined straight out to it; the far face, hidden, pointing down
      const faces = DECAGON.map(({ x, z }) => ({ x: x / PHI, z: z / PHI }));
      polygon(geometry, DECAGON);
      for (let k = 0; k < 10; k++) {
        const hidden = k % 2 === 1;
        geometry.createLine(faces[k], faces[(k + 2) % 10], { dashed: hidden });
        geometry.createLine(faces[k], DECAGON[k], { dashed: hidden });
      }
    }
  }
];
