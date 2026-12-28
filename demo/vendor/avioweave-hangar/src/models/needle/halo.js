// Needle's halos: the shared driver (src/common/halo.js) over Needle's light visibility (visibility.js).
import { haloDriver as shared } from '../../common/halo.js';
import { lightVisibility } from './visibility.js';
export const haloDriver = (group, view) => shared(group, view, lightVisibility);
