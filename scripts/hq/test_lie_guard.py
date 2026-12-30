import unittest

import numpy as np

from lie_guard import active, ball


LOG = """[HQ_STAND] bending patches=54 material=MID_M_PressedSod_0
[HQ_GRASS_COUNT] mesh=SM_SodA total=6492 a=1690 b=1605 c=1605 far=1592 center=(-85.7,-428.5)
[HQ_FPS] hole=autumn-ridge/1/summer/day/yellow fps=62.5
roughball {
"""


class LieTests(unittest.TestCase):
    def test_patch_counts(self):
        self.assertEqual(active(LOG, 'SM_SodA'), [54, 1690, 1605, 1605, 1592])
        for before, after in [('patches=54', 'patches=0'), ('MID_M_PressedSod', 'M_Sod'),
                              ('a=1690', 'a=0'), ('-85.7', '-75.7'), ('summer', 'autumn'),
                              ('roughball {', 'absent {'), ('SM_SodA', 'SM_SodB')]:
            with self.subTest(before=before), self.assertRaises(ValueError):
                active(LOG.replace(before, after), 'SM_SodA')

    def test_connected_area(self):
        rgb = np.zeros((80, 80, 3), dtype=np.uint8)
        rgb[30:50, 30:50] = 220
        rgb[:30, :30] = 255
        rgb[30:50, 50] = (220, 220, 145)
        self.assertEqual(ball(rgb), 400)
        rgb[44:46] = 0
        self.assertEqual(ball(rgb), 280)
        rgb[40, 40] = 0
        with self.assertRaises(ValueError):
            ball(rgb)

    def test_local_mesh_binding(self):
        names = ('SM_Inner', 'SM_Outer')
        meshes = ''.join(f'[HQ_STAND] rooted={name}{letter}\n'
                         for name in names for letter in 'ABCD')
        prior = meshes + 'Captured: tee\n'
        log = prior + '[HQ_STAND] dense=12\n' + LOG.replace('PressedSod', 'Stem')
        self.assertEqual(active(log, 'SM_SodA', 'MID_M_Stem', names)[0], 54)
        for before, after in [('OuterD', 'InnerD'), ('InnerA', 'StaleA'),
                              ('dense=12', 'dense=54'), ('dense=12', 'dense=0'),
                              ('dense=12', ''), ('MID_M_Stem', 'MID_M_Stems')]:
            with self.subTest(before=before), self.assertRaises(ValueError):
                active(log.replace(before, after), 'SM_SodA', 'MID_M_Stem', names)
