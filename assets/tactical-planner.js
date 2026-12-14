/* Bounded search using visible combat state. No access to the opponent's hand. */
(function installTacticalPlanner(api) {
  const Game = api.WarpfrontGame;
  const proto = Game.prototype;
  function score(g) {
    if (g.s.enemyHP <= 0) return -1000000;
    if (g.s.playerHP <= 0) return 1000000;
    let result = (g.s.enemyHP - g.s.playerHP) * 2;
    result += (g.s.enemyCmdArmor - g.s.playerCmdArmor) * .6;
    for (const side of ['e', 'p']) {
      for (const u of g.units(side)) {
        const strength = Math.max(g.unitPower(u, side, '近战'), g.unitPower(u, side, '远程'));
        const value = u.hp * .85 + (u.armor || 0) * .5 + strength * 1.4 +
          CARDS[u.card].cost * .7 + g.skillList(u).length * 1.4 +
          (g.guards(side).some(v => v.uid === u.uid) ? 3 : 0);
        let adjusted = value + (g.orkThreat?.(side,u)||0);
        if (u.stunTurns || u.stunnedThisTurn) adjusted -= strength * 1.3;
        if (u.silenceTurns || u.silencedThisTurn) adjusted -= g.skillList(u).length * 1.2;
        for (const [kind, order] of Object.entries(u.orders || {})) {
          if (order.turn < g.s.turn) continue;
          adjusted -= kind === 'mute' ? g.skillList(u).length * 1.2 : order.amount * .7;
        }
        result += side === 'e' ? adjusted : -adjusted;
      }
    }
    if (g.guards('e').length && g.units('p').length) {
      const threat=g.units('p').reduce((sum,u)=>sum+Math.max(g.unitPower(u,'p','近战'),g.unitPower(u,'p','远程')),0);
      result += 6 + Math.min(16,threat) * .6;
    }
    return result;
  }
  function moves(g, side, limit = 7) {
    const enemy = side === 'e' ? 'p' : 'e';
    const actors = g.units(side).filter(u => u.ready && !u.stunnedThisTurn).map(u => u.uid);
    if (!g.s[g.cmdUsedKey(side)]) actors.push('commander');
    const targets = g.units(enemy).filter(u => !u.hidden && u.card !== 36).map(u => u.uid);
    if (!g.s[enemy === 'p' ? 'playerMarboHidden' : 'enemyMarboHidden']) targets.push('commander');
    const choices = [];
    for (const actor of actors) {
      for (const mode of ['近战', '远程']) {
        const unit = actor === 'commander' ? null : g.find(side, actor);
        if ((unit ? g.unitPower(unit, side, mode) : g.leaderPower(side, mode)) <= 0) continue;
        const guards = g.guards(enemy).filter(u => !u.hidden && u.card !== 36);
        const commanderBypass = actor === 'commander' && g.s[side === 'e' ? 'enemyMarboBypass' : 'playerMarboBypass'];
        const legalTargets = guards.length && !commanderBypass && !(unit && g.canBypass(unit, mode))
          ? guards.map(u => u.uid) : targets;
        for (const target of legalTargets) {
          const next = new Game(g.s);
          if (next.attack(side, actor, target, mode) !== '') continue;
          // A player may deploy after attacking; the AI must also use a freed slot.
          if (side === 'e') deployGuard(next);
          choices.push({actor, target, mode, game: next, score: score(next)});
        }
      }
    }
    choices.sort((a, b) => side === 'e' ? b.score - a.score : a.score - b.score);
    return choices.slice(0, limit);
  }
  function replyValue(g) {
    if (Math.abs(score(g)) >= 1000000) return score(g);
    const reply = new Game(g.s);
    reply.s.turn++;
    reply.s.cmdUsed = false;
    reply.beginSide('p');
    const responses = moves(reply, 'p', 1);
    return responses.length ? Math.min(score(g), responses[0].score) : score(g);
  }
  proto.aiAttackPhase = function() {
    const started = performance.now();
    for (let step = 0; step < (this.s.enemyOrkExtraAttack?8:7) && this.s.enemyHP > 0 && this.s.playerHP > 0; step++) {
      const base = score(this);
      const options = moves(this, 'e');
      let best = null, bestValue = base;
      for (const option of options) {
        let value = option.score;
        if (value <= -1000000) continue;
        if (value < 1000000 && performance.now() - started < 180) {
          // Consider a second attack with a different actor or target.
          const [follow] = moves(option.game, 'e', 1);
          const reply = replyValue(option.game);
          // A forced win with the next attacker outranks an exchange.
          // Otherwise score passing at this point as well as continuing.
          if (follow?.score === 1000000) value = 990000;
          else if (reply === -1000000) {
            value = follow && follow.score > -1000000 ? replyValue(follow.game) : reply;
          } else value = Math.max(value, follow?.score ?? value) * .7 + reply * .3;
        }
        if (value > bestValue + .05) {
          best = option;
          bestValue = value;
        }
      }
      if (!best) break;
      this.attack('e', best.actor, best.target, best.mode);
      deployGuard(this);
    }
  };
  // The commander is included in the same search, avoiding an extra suicidal attack.
  proto.aiCommanderAttackPhase = function() {};
  const guardSkills = {
    '极乐侍从': 0,
    '紫金近卫': 0,
    '凤凰卫队': 2
  };
  for (const card of CARDS) {
    const index = guardSkills[card.name];
    if (index !== undefined) {
      card.vanguardSkillIndex = index;
      card.vanguardSkillCost = card.skills[index].cost;
    }
  }
  function isVanguardCard(card) {
    return !!card.guard || Number.isInteger(card.vanguardSkillIndex);
  }
  function guardPlan(g, allowFull = false) {
    if (g.guards('e').length) return null;
    const plans = [];
    for (let index = 0; index < g.hand('e').length; index++) {
      const card = CARDS[g.hand('e')[index]];
      if (!isVanguardCard(card)) continue;
      const trial = new Game(g.s);
      if (trial.units('e').length >= 6) {
        if (!allowFull) continue;
        trial.units('e').pop();
      }
      const uid = trial.s.nextId, energy = trial.s.enemyEnergy;
      if (!trial.deploy('e', index)) continue;
      if (!card.guard && !trial.useSkill('e', uid, null, card.vanguardSkillIndex)) continue;
      const unit = trial.find('e', uid);
      if (!unit || !trial.guards('e').some(u => u.uid === uid)) continue;
      const cost = energy - trial.s.enemyEnergy;
      plans.push({index, native:!!card.guard, skill:card.vanguardSkillIndex, cost,
        value:(unit.hp + (unit.armor || 0) + 3) / Math.max(1,cost)});
    }
    plans.sort((a,b)=>b.value-a.value);
    return plans[0] || null;
  }
  function deployGuard(g) {
    if (g.units('e').length >= 6) return;
    const plan = guardPlan(g);
    if (!plan) return;
    const uid = g.s.nextId;
    if (g.deploy('e', plan.index) && !plan.native) g.useSkill('e', uid, null, plan.skill);
  }
  function protectGuardBudget(g, action) {
    const plan = g.units('e').length >= 6 ? guardPlan(g, true) : null;
    const reserve = plan ? plan.cost : 0;
    g.s.enemyEnergy -= reserve;
    try { return action(); }
    finally { g.s.enemyEnergy += reserve; }
  }
  function activateGuard(g) {
    if (g.guards('e').length) return;
    for (const unit of g.units('e')) {
      const index = guardSkills[CARDS[unit.card].name];
      if (index === undefined || (unit.card === 24 && unit.hp <= 3)) continue;
      if (g.canSkill('e', unit, index) && g.useSkill('e', unit.uid, null, index) && g.guards('e').length) return;
    }
  }
  const deployPhase = proto.aiDeployPhase;
  proto.aiDeployPhase = function() {
    activateGuard(this);
    deployGuard(this);
    return deployPhase.call(this);
  };
  const unitSkillPhase = proto.aiUnitSkillPhase;
  proto.aiUnitSkillPhase = function() {
    activateGuard(this);
    return unitSkillPhase.call(this);
  };
  function reserveSlot(g, action) {
    const old = g._reserveVanguardSlot;
    g._reserveVanguardSlot = true;
    try { return action(); }
    finally { g._reserveVanguardSlot = old; }
  }
  const spawn = proto.spawn;
  proto.spawn = function(side, id, token) {
    if (side === 'e' && this._reserveVanguardSlot && this.units(side).length >= 5 &&
        !this.guards(side).length && !isVanguardCard(CARDS[id])) return null;
    return spawn.call(this, side, id, token);
  };
  const deploy = proto.deploy;
  proto.deploy = function(side, index) {
    const card = CARDS[this.hand(side)[Number(index)]];
    if (side === 'e' && this._reserveVanguardSlot && card && card.kind !== 'tactic' &&
        this.units(side).length >= 5 && !this.guards(side).length && !isVanguardCard(card)) return false;
    return deploy.call(this, side, index);
  };
  const reserveDeploy = proto.aiDeployPhase;
  proto.aiDeployPhase = function() {
    activateGuard(this);
    return reserveSlot(this, () => protectGuardBudget(this, () => reserveDeploy.call(this)));
  };
  const reserveSkills = proto.aiUnitSkillPhase;
  proto.aiUnitSkillPhase = function() {
    activateGuard(this);
    return reserveSlot(this, () => protectGuardBudget(this, () => reserveSkills.call(this)));
  };
  const commanderSkills = proto.aiCommanderSkillPhase;
  proto.aiCommanderSkillPhase = function() {
    const guard = this.guards('e');
    const lethal = !this.guards('p').length && this.s.playerHP <= this.leaderPower('e','近战') + 4;
    if (this.s.enemyCommander === 'emperors' && guard.length === 1 &&
        guard[0].hp === 3 && this.units('p').length && !lethal) return;
    return protectGuardBudget(this, () => commanderSkills.call(this));
  };
  const deployScore = proto.aiDeployScore;
  proto.aiDeployScore = function(id) {
    const c = CARDS[id];
    let value = deployScore.call(this, id);
    if (c.guard && !this.guards('e').length) {
      const incoming = this.units('p').reduce((n, u) => n + Math.max(this.unitPower(u, 'p', '近战'), this.unitPower(u, 'p', '远程')), 0);
      value += this.s.enemyHP < incoming + 5 ? 15 : 3;
    }
    if (c.kind === 'tactic') {
      const index = this.hand('e').indexOf(id);
      if (index < 0) return value;
      const trial = new Game(this.s);
      const target = c.target ? trial.chooseTacticTarget('e', c) : null;
      if (!trial.playTactic('e', index, target)) return -100;
      const gain = score(trial) - score(this);
      const draws = Math.max(0, trial.hand('e').length - this.hand('e').length + 1);
      const drawValue = draws * (this.hand('e').length <= 5 ? 5 : 2);
      value = gain * 1.5 + drawValue + 3;
      // Preserve cards whose board effect is currently unusable.
      if (gain <= 0 && drawValue === 0) return -100;
    }
    return value;
  };
  const skillTarget = proto.aiBestSkillTarget;
  proto.aiBestSkillTarget = function(side, damage = 0) {
    // Targeted damage skills do not obey ordinary-attack Vanguard interception.
    const options = this.units(side).slice().sort((a, b) => {
      const value = u => {
        const d = this.aiDamageValue(u, damage, side, '技能');
        return d.hpLoss * 2 + d.armorLoss * .4 + this.aiThreatValue(u) * .5 +
          (d.lethal ? 20 + this.aiThreatValue(u) : 0);
      };
      return value(b) - value(a);
    });
    return options[0] || skillTarget.call(this, side, damage);
  };
})(window.WARPFRONT_45);
