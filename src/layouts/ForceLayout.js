/**
 * ForceLayout - D3 force-directed layout
 */

export class ForceLayout {
  constructor(model, options = {}) {
    this.model = model;
    this.options = {
      linkDistance: 120,
      chargeStrength: -400,
      collisionRadius: 40,
      fixExisting: false,
      animated: true,
      ...options
    };
    this.simulation = null;
    this.onTick = null;
    this.onEnd = null;
  }

  start(width, height) {
    const devices = Array.from(this.model.devices.values());
    const links = Array.from(this.model.links.values()).map(l => ({
      source: l.source.device,
      target: l.target.device,
      id: l.id,
    }));

    let maxFixedY = -Infinity;
    const unfixedDevices = [];

    devices.forEach(d => {
      if (d.position) {
        d.x = d.position.x;
        d.y = d.position.y;
        if (this.options.fixExisting) {
          d.fx = d.position.x;
          d.fy = d.position.y;
          if (d.position.y > maxFixedY) maxFixedY = d.position.y;
        }
      } else {
        unfixedDevices.push(d);
      }
    });

    // Initialize unfixed devices below the fixed layer
    if (this.options.fixExisting && maxFixedY > -Infinity) {
      const targetY = maxFixedY + this.options.linkDistance * 2;
      unfixedDevices.forEach(d => {
        if (!d.x) d.x = width / 2 + (Math.random() - 0.5) * 200;
        if (!d.y) d.y = targetY + (Math.random() - 0.5) * 50;
      });
    } else {
      unfixedDevices.forEach(d => {
        if (!d.x) d.x = width / 2 + (Math.random() - 0.5) * 100;
        if (!d.y) d.y = height / 2 + (Math.random() - 0.5) * 100;
      });
    }

    this.simulation = d3.forceSimulation(devices)
      .force('link', d3.forceLink(links).id(d => d.id).distance(this.options.linkDistance))
      .force('charge', d3.forceManyBody().strength(this.options.chargeStrength))
      .force('collision', d3.forceCollide().radius(this.options.collisionRadius));

    // Apply Y bias on unfixed nodes to keep them below the fixed layer
    if (this.options.fixExisting && maxFixedY > -Infinity && unfixedDevices.length > 0) {
      const targetY = maxFixedY + this.options.linkDistance * 2;
      const unfixedIds = new Set(unfixedDevices.map(d => d.id));
      this.simulation.force('y', d3.forceY().y(d => unfixedIds.has(d.id) ? targetY : d.y).strength(d => unfixedIds.has(d.id) ? 0.1 : 0));
    }

    // Only apply center force if no fixed nodes (pure force layout)
    if (!this.options.fixExisting) {
      this.simulation.force('center', d3.forceCenter(width / 2, height / 2));
    }

    // Always register tick/end handlers for drag support
    this.simulation.on('tick', () => { if (this.onTick) this.onTick(); });
    this.simulation.on('end', () => { if (this.onEnd) this.onEnd(); });

    if (!this.options.animated) {
      // Not animated: run simulation to completion immediately
      this.simulation.stop();
      const iterations = Math.ceil(Math.log(this.simulation.alphaMin()) / Math.log(1 - this.simulation.alphaDecay()));
      for (let i = 0; i < iterations; i++) {
        this.simulation.tick();
      }
      // Render once at the end
      if (this.onTick) this.onTick();
      if (this.onEnd) this.onEnd();
    }
  }

  stop() {
    if (this.simulation) this.simulation.stop();
  }

  restart(alpha = 0.3) {
    if (this.simulation) this.simulation.alpha(alpha).restart();
  }

  fixNode(id, x, y) {
    const d = this.model.getDevice(id);
    if (d) { d.fx = x; d.fy = y; }
  }

  releaseNode(id) {
    const d = this.model.getDevice(id);
    if (d) { d.fx = null; d.fy = null; }
  }
}
