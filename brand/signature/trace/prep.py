# Step 1: the ink mask -> distance transform + one-pixel skeleton (ink.npy, dt.npy, sk.npy), read by trace.py and fit.py.
from PIL import Image
import numpy as np
from skimage.morphology import skeletonize
from scipy import ndimage as ndi
ink = np.array(Image.open('source-ink.png').convert('L')) < 128   # black = ink
np.save('ink.npy', ink); np.save('dt.npy', ndi.distance_transform_edt(ink)); np.save('sk.npy', skeletonize(ink))
print('ink px', int(ink.sum()), 'skeleton px', int(skeletonize(ink).sum()))
