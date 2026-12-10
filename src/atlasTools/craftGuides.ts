/**
 * Static offline craft guides. Plain steps for common hand techniques.
 * Each guide names where its steps come from, so a reader knows what was checked.
 */
export interface CraftGuide {
  id: string;
  title: string;
  summary: string;
  source: string;
  steps: string[];
}

const BASIC_TECHNIQUE = 'Standard hand-technique steps, written from general practice. Not checked against a published text.';

export const CRAFT_GUIDES: CraftGuide[] = [
  {
    id: 'running-stitch',
    title: 'Running stitch',
    summary: 'The simplest hand stitch. Good for seams, gathers and basting.',
    source: BASIC_TECHNIQUE,
    steps: [
      'Thread a needle and knot the end.',
      'Push the needle up through the fabric from the back, at the start of the line.',
      'Weave the needle in and out along the line, keeping stitches even in length.',
      'Pull the thread through gently. Do not pull so tight that the fabric puckers.',
      'Finish with two small backstitches or a knot on the back.',
    ],
  },
  {
    id: 'backstitch',
    title: 'Backstitch',
    summary: 'A strong, continuous seam. Each stitch overlaps the one before.',
    source: BASIC_TECHNIQUE,
    steps: [
      'Bring the needle up one stitch length ahead of the line, then back down at the start point.',
      'Come up one stitch length ahead of the last stitch.',
      'Go back down into the end of the previous stitch, so the stitches touch with no gap.',
      'Repeat along the line. Check the back for a continuous row of stitches.',
    ],
  },
  {
    id: 'whip-stitch',
    title: 'Whip stitch',
    summary: 'Joins two edges over the top. Used for felt, leather and closing a seam.',
    source: BASIC_TECHNIQUE,
    steps: [
      'Hold the two edges together, with the good side facing out.',
      'Pass the needle through both layers near the edge, from back to front.',
      'Go over the edge and repeat at an even distance.',
      'Pull each stitch snug. Finish with a knot hidden inside the seam.',
    ],
  },
  {
    id: 'knit-stitch',
    title: 'Knit stitch',
    summary: 'The basic knitting stitch. Every row is knit stitches for garter stitch.',
    source: BASIC_TECHNIQUE,
    steps: [
      'Hold the needle with the cast-on stitches on the left needle, yarn at the back.',
      'Insert the right needle into the front of the first stitch, from left to right.',
      'Wrap the yarn counter-clockwise around the right needle.',
      'Draw the loop back through the stitch, from front to back, and slide the old stitch off.',
      'Repeat for every stitch. Turn the work and knit the next row.',
    ],
  },
  {
    id: 'purl-stitch',
    title: 'Purl stitch',
    summary: 'The reverse of a knit stitch. Knit one row and purl the next for stockinette.',
    source: BASIC_TECHNIQUE,
    steps: [
      'Hold the yarn at the front of the work.',
      'Insert the right needle into the front of the stitch, from right to left.',
      'Wrap the yarn counter-clockwise around the right needle, from front to back.',
      'Draw the loop through toward you and slide the old stitch off.',
    ],
  },
  {
    id: 'bind-off',
    title: 'Bind off',
    summary: 'Closes the last row so the edge does not unravel.',
    source: BASIC_TECHNIQUE,
    steps: [
      'Knit two stitches.',
      'With the left needle, lift the first stitch over the second and off the needle.',
      'Knit one more stitch so there are two on the right needle again. Repeat the lift.',
      'When one stitch is left, cut the yarn, leaving a tail about 15 cm long. Pull it through the last loop.',
    ],
  },
];
