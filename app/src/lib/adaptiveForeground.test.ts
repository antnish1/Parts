import { describe, expect, it } from 'vitest';
import { contrast, readableColor } from './adaptiveForeground';
describe('adaptive foreground',()=>{
 it('preserves readable text',()=>expect(readableColor([255,255,255],[0,36,71])).toEqual([255,255,255]));
 it('corrects dark on dark',()=>expect(contrast(readableColor([15,30,45],[25,36,53]),[25,36,53])).toBeGreaterThanOrEqual(4.5));
 it('corrects light on light',()=>expect(contrast(readableColor([220,230,240],[255,255,255]),[255,255,255])).toBeGreaterThanOrEqual(4.5));
 it('retains semantic hue where possible',()=>{const c=readableColor([185,28,28],[25,36,53]);expect(c[0]).toBeGreaterThan(c[1]);expect(contrast(c,[25,36,53])).toBeGreaterThanOrEqual(4.5);});
});
