import { describe, expect, it } from 'vitest';
import { deviceWords } from '../src/agentWords.ts';

describe('what a device is called', () => {
  it('knows a browser from the desktop app by its name', () => {
    expect(deviceWords('desktop', 'Chrome on Mac')).toEqual({ is: 'Browser', on: 'Bible CLI in a browser', looks: 'desktop' });
    expect(deviceWords('desktop', 'Samsung Internet on Android').looks).toBe('phone');
    expect(deviceWords('desktop', 'Browser').is).toBe('Browser');
  });
  it('leaves every other computer, terminal and phone as it was', () => {
    expect(deviceWords('desktop', 'Ruth’s MacBook Air')).toEqual({ is: 'Desktop app', on: 'The Bible CLI desktop app', looks: 'desktop' });
    // a computer somebody named after a browser is still a computer
    expect(deviceWords('desktop', 'Chrome box').is).toBe('Desktop app');
    expect(deviceWords('terminal', 'Safari').is).toBe('Terminal');
    expect(deviceWords('phone', 'Chrome on iPhone').is).toBe('Phone or tablet');
  });
});
