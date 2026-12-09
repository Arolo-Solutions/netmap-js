/**
 * ManualLayout - Uses predefined positions from device data
 */

export class ManualLayout {
  constructor(model) {
    this.model = model;
  }

  apply() {
    for (const device of this.model.devices.values()) {
      if (device.position) {
        device.x = device.position.x;
        device.y = device.position.y;
      }
    }
  }
}
