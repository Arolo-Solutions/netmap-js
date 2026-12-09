/**
 * DeviceRenderer - Renders network devices as SVG elements
 */

import { deviceIcons } from '../icons/devices.js';
import { LabelPositioner } from '../utils/LabelPositioner.js';
import { statusColor } from '../utils/status.js';

/**
 * State classes of devices: netmap-device-pruned (grey) or
 * netmap-device-excluded (grey and crossed out), from device.state.
 */
function applyDeviceState(selection) {
  selection
    .classed('netmap-device-pruned', d => d.state === 'pruned')
    .classed('netmap-device-excluded', d => d.state === 'excluded')
    .attr('data-state', d => d.state || null);
}

export class DeviceRenderer {
  constructor(svg, model, events, selection = null, highlights = null) {
    this.svg = svg;
    this.selection = selection;
    this.model = model;
    this.events = events;
    this.deviceGroup = svg.append('g').attr('class', 'netmap-devices');
    this.debugGroup = svg.append('g').attr('class', 'netmap-debug');
    this.highlights = highlights;
    this.showDebugBoxes = false;
    // Device labels prefer top center first
    this.labelPositioner = new LabelPositioner({
      centeredPositions: [
        { dx: 0, dy: -22, anchor: 'middle' },    // top center
        { dx: 0, dy: 28, anchor: 'middle' },     // bottom center
        { dx: -24, dy: 4, anchor: 'end' },       // left center
        { dx: 24, dy: 4, anchor: 'start' },      // right center
      ],
      cornerPositions: [
        { dx: 22, dy: -14, anchor: 'start' },    // top-right
        { dx: -22, dy: -14, anchor: 'end' },     // top-left
        { dx: 22, dy: 20, anchor: 'start' },     // bottom-right
        { dx: -22, dy: 20, anchor: 'end' },      // bottom-left
      ]
    });
  }

  render() {
    // Filter out devices in collapsed groups
    const devices = Array.from(this.model.devices.values())
      .filter(d => !this.model.getCollapsedGroupForDevice(d.id));
    const self = this;

    const nodes = this.deviceGroup.selectAll('.netmap-device')
      .data(devices, d => d.id);

    const enter = nodes.enter()
      .append('g')
      .attr('class', 'netmap-device')
      .attr('data-id', d => d.id);

    // Selection frame, under the icon, shown by the netmap-device-selected class
    enter.append('rect')
      .attr('class', 'netmap-device-selection')
      .attr('x', -23)
      .attr('y', -23)
      .attr('width', 46)
      .attr('height', 46)
      .attr('rx', 7);

    // Icon (drawn below, and again when the type changes)
    enter.append('g')
      .attr('class', 'netmap-device-icon')
      .attr('transform', 'translate(-20, -20)');

    // Cross drawn over the icon of an excluded device (state 'excluded')
    const mark = enter.append('g').attr('class', 'netmap-device-state-mark');
    mark.append('path').attr('d', 'M -14 -14 L 14 14 M 14 -14 L -14 14');

    // Status indicator
    enter.append('circle')
      .attr('class', 'netmap-device-status')
      .attr('cx', 12)
      .attr('cy', -14)
      .attr('r', 6);

    // Label
    enter.append('text')
      .attr('class', 'netmap-device-label')
      .attr('y', 30)
      .attr('text-anchor', 'middle');

    // Events
    enter
      .on('click', (event, d) => { event.stopPropagation(); self.events.emit('device:click', { device: d, event }); })
      .on('dblclick', (event, d) => { event.stopPropagation(); self.events.emit('device:dblclick', { device: d, event }); })
      .on('contextmenu', (event, d) => { event.preventDefault(); self.events.emit('device:contextmenu', { device: d, event }); })
      .on('mouseenter', (event, d) => self.events.emit('device:hover', { device: d, event }))
      .on('mouseleave', (event, d) => self.events.emit('device:hoverout', { device: d, event }));

    // Update all
    const all = nodes.merge(enter);
    all.attr('transform', d => `translate(${d.x || 0}, ${d.y || 0})`);
    all.select('.netmap-device-icon')
      .each(function(d) {
        if (this.dataset.type === d.type) return;
        this.dataset.type = d.type;
        this.innerHTML = deviceIcons[d.type] || deviceIcons.unknown;
      })
      .style('color', d => d.color || null);
    all.select('.netmap-device-status')
      .attr('class', 'netmap-device-status')
      .style('fill', d => statusColor(d.status))
      .style('display', d => d.status ? null : 'none');
    all.select('.netmap-device-label').text(d => d.name);
    all.classed('netmap-device-highlighted', d => !!this.highlights?.hasDevice(d.id));
    applyDeviceState(all);

    nodes.exit().remove();
    this.applySelection();

    // Position labels to avoid overlaps
    this.positionLabels();
  }

  positionLabels() {
    const devices = Array.from(this.model.devices.values())
      .filter(d => !this.model.getCollapsedGroupForDevice(d.id));
    const links = Array.from(this.model.links.values());

    this.labelPositioner.positionLabels(devices, devices, links);

    // Apply positions
    this.deviceGroup.selectAll('.netmap-device-label')
      .attr('x', d => d._labelPos.dx)
      .attr('y', d => d._labelPos.dy)
      .attr('text-anchor', d => d._labelPos.anchor);

    // Show debug bounding boxes
    if (this.showDebugBoxes) {
      this.renderDebugBoxes(devices);
    }
  }

  renderDebugBoxes(devices) {
    const labelHeight = 14;

    const boxes = this.debugGroup.selectAll('.netmap-debug-box')
      .data(devices, d => d.id);

    const enter = boxes.enter()
      .append('rect')
      .attr('class', 'netmap-debug-box')
      .attr('fill', 'none')
      .attr('stroke', 'red')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2,2');

    boxes.merge(enter).each(function(d) {
      const labelWidth = d.name.length * 7;
      const pos = d._labelPos;
      const labelX = d.x + pos.dx;
      const labelY = d.y + pos.dy;

      let labelLeft;
      if (pos.anchor === 'middle') {
        labelLeft = labelX - labelWidth / 2;
      } else if (pos.anchor === 'start') {
        labelLeft = labelX;
      } else {
        labelLeft = labelX - labelWidth;
      }

      const labelTop = labelY - labelHeight * 0.8;

      d3.select(this)
        .attr('x', labelLeft)
        .attr('y', labelTop)
        .attr('width', labelWidth)
        .attr('height', labelHeight);
    });

    boxes.exit().remove();
  }

  updateSingle(id) {
    const device = this.model.getDevice(id);
    if (!device) return;
    const node = this.deviceGroup.selectAll('.netmap-device').filter(d => d.id === id);
    node.attr('transform', `translate(${device.x || 0}, ${device.y || 0})`);
    node.select('.netmap-device-icon').style('color', device.color || null);
    node.select('.netmap-device-status')
      .attr('class', 'netmap-device-status')
      .style('fill', statusColor(device.status))
      .style('display', device.status ? null : 'none');
    applyDeviceState(node);
  }

  /** Redraws the state classes of every drawn device (no re-render). */
  applyStates() {
    applyDeviceState(this.deviceGroup.selectAll('.netmap-device'));
  }

  /**
   * Marks the selected devices: class netmap-device-selected, and the selection
   * color as --netmap-selection-color on the device when one was given.
   */
  applySelection() {
    const sel = this.selection;
    const color = sel?.color || null;
    this.deviceGroup.selectAll('.netmap-device').each(function(d) {
      const selected = !!sel && sel.hasDevice(d.id);
      this.classList.toggle('netmap-device-selected', selected);
      if (selected && color) this.style.setProperty('--netmap-selection-color', color);
      else this.style.removeProperty('--netmap-selection-color');
    });
  }

  getDeviceGroup() {
    return this.deviceGroup;
  }
}
