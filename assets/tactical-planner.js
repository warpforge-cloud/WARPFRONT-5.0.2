/* Bounded search using visible combat state. No access to the opponent's hand. */
(function installTacticalPlanner(api) {
  const Game = api.WarpfrontGame;
  const proto = Game.prototype;
  const win = 1000000;
  const modes = ['近战', '远程'];

  function trialGame(g) {
    const trial = new Game({...g.s, logs: []});
    trial.log = () => {};
    return trial;
  }

  function score(g) {
    if (g.s.enemyHP <= 0) return -win;
    if (g.s.playerHP <= 0) return win;
    const lifeValue = hp => hp * 2 - Math.max(0, 12 - hp) * 1.4;
    let result = lifeValue(g.s.enemyHP) - lifeValue(g.s.playerHP);
    result += (g.s.enemyCmdArmor - g.s.playerCmdArmor) * .6;
    for (const side of ['e', 'p']) {
      const guards = g.guards(side);
      const foe = side === 'e' ? 'p' : 'e';
      if (guards.length && g.units(foe).length) {
        const attack = g.units(foe).reduce((sum, u) => sum + Math.max(
          g.unitPower(u, foe, '近战'), g.unitPower(u, foe, '远程')), 0);
        result += (side === 'e' ? 1 : -1) * (4 + Math.min(16, attack) * .4);
      }
      for (const u of g.units(side)) {
        const strength = Math.max(g.unitPower(u, side, '近战'), g.unitPower(u, side, '远程'));
        const value = u.hp * .85 + (u.armor || 0) * .5 + strength * 1.4 +
          CARDS[u.card].cost * .7 + g.skillList(u).length * 1.4 +
          (guards.some(v => v.uid === u.uid) ? 3 : 0);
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
    return result;
  }

  function moves(g, side, commanderOnly = false) {
    const enemy = side === 'e' ? 'p' : 'e';
    const units = g.units(side).filter(u => u.ready && !u.stunnedThisTurn);
    const actors = units.map(u => u.uid);
    if (!g.s[g.cmdUsedKey(side)] && !g.leader(side)?.pending) actors.push('commander');
    const targets = commanderOnly ? [] : g.units(enemy).filter(u => !u.hidden && u.card !== 36).map(u => u.uid);
    if (!g.s[enemy === 'p' ? 'playerMarboHidden' : 'enemyMarboHidden']) targets.push('commander');
    const guards = g.guards(enemy);
    const visibleGuards = guards.filter(u => !u.hidden && u.card !== 36).map(u => u.uid);
    const choices = [];
    for (const actor of actors) {
      const unit = actor === 'commander' ? null : g.find(side, actor);
      const commanderBypass = !unit && g.s[side === 'e' ? 'enemyMarboBypass' : 'playerMarboBypass'];
      for (const mode of modes) {
        if ((unit ? g.unitPower(unit, side, mode) : g.leaderPower(side, mode)) <= 0) continue;
        const legalTargets = guards.length && !commanderBypass && !(unit && g.canBypass(unit, mode))
          ? visibleGuards : targets;
        for (const target of legalTargets) {
          const next = trialGame(g);
          if (next.attack(side, actor, target, mode) !== '') continue;
          choices.push({actor, target, mode, game: next, score: score(next)});
        }
      }
    }
    return choices;
  }

  function attackOrder(g, side) {
    const enemy = side === 'e' ? 'p' : 'e';
    return g.s[g.hpKey(enemy)] + g.s[g.armorKey(enemy)] +
      g.guards(enemy).reduce((total, unit) => total + unit.hp + unit.armor, 0);
  }

  function replyValue(g) {
    const before = score(g);
    if (Math.abs(before) >= win) return before;
    let reply = trialGame(g);
    reply.finishOrkSide?.('e');
    reply.s.rangedBonusSide = null;
    reply.finishEnemyEffects();
    reply.s.turn++;
    reply.s.cmdUsed = false;
    reply.beginSide('p');
    // First look for direct lethal, including a sequence that breaks Vanguard.
    const exposedLife = reply.s.enemyHP + reply.s.enemyCmdArmor;
    const attackers = reply.units('p').filter(u => u.ready && !u.stunnedThisTurn);
    const incoming = attackers.reduce((sum, u) => sum + Math.max(...modes.map(mode =>
      reply.unitPower(u, 'p', mode))) + 2, Math.max(...modes.map(mode => reply.leaderPower('p', mode))) + 2);
    if (incoming >= exposedLife) {
      let rush = reply;
      for (let i = 0; i <= attackers.length; i++) {
        const choices = moves(rush, 'p', true).filter(move => move.game.s.playerHP > 0);
        const attack = choices.sort((a, b) => attackOrder(a.game, 'p') - attackOrder(b.game, 'p') ||
          a.score - b.score)[0];
        if (!attack) break;
        if (attack.score === -win) return before - win / 2;
        rush = attack.game;
      }
    }
    // Account for a short sequence of favorable trades when neither leader is about to die.
    let worst = before;
    for (let i = 0; i < 2; i++) {
      const [attack] = moves(reply, 'p').sort((a, b) => a.score - b.score);
      if (!attack || attack.score >= worst) break;
      worst = attack.score;
      reply = attack.game;
      if (worst === -win) return before - win / 2;
    }
    return before * .75 + worst * .25;
  }

  function combatKey(g) {
    const s = g.s;
    return JSON.stringify([
      s.playerHP, s.playerCmdArmor, s.enemyHP, s.enemyCmdArmor, s.enemyCmdUsed,
      s.enemyOrkExtraAttack, s.enemyMarboNextAttackBonus, s.enemyMarboHidden,
      s.playerOrkDeathUsed, s.enemyOrkDeathUsed, s.enemyOrkKillUsed,
      s.nextId, s.playerUnits, s.enemyUnits
    ]);
  }

  function attackPlan(g) {
    let best = null;
    const opening = moves(g, 'e');
    if (!opening.length) return null;
    const lethal = opening.find(move => move.score === win);
    if (lethal) return [lethal];
    let bestValue = replyValue(g);
    let frontier = [{game: g, line: []}];
    for (let depth = 0; depth < 4 && frontier.length; depth++) {
      const next = [];
      const seen = new Set();
      for (const node of frontier) {
        for (const move of depth === 0 ? opening : moves(node.game, 'e')) {
          if (move.score <= -win) continue;
          const after = combatKey(move.game);
          if (seen.has(after)) continue;
          seen.add(after);
          const line = [...node.line, {actor: move.actor, target: move.target, mode: move.mode, after}];
          if (move.score === win) return line;
          // Keep promising lines that hurt the enemy commander or open a path to them.
          const rank = move.score - attackOrder(move.game, 'e') * .6;
          next.push({game: move.game, line, rank});
        }
      }
      frontier = next.sort((a, b) => b.rank - a.rank).slice(0, 3);
      for (const node of frontier.slice(0, bestValue < -win / 4 ? 3 : 1)) {
        let after = node.game;
        if (after.s.enemyEnergy > 0 && after.units('e').length < g.units('e').length &&
            !after.guards('e').length) {
          after = trialGame(after);
          deployGuard(after);
        }
        const value = replyValue(after);
        if (value > bestValue + .05) {
          best = node.line;
          bestValue = value;
        }
      }
    }
    return best;
  }

  proto.aiAttackPhase = function() {
    let line = [];
    const initialSize = this.units('e').length;
    let boardSize = initialSize;
    for (let step = 0; step < 8 && this.s.enemyHP > 0 && this.s.playerHP > 0; step++) {
      if (!line.length) line = attackPlan(this);
      if (!line) break;
      const {actor, target, mode, after} = line.shift();
      if (this.attack('e', actor, target, mode) !== '') break;
      if (combatKey(this) !== after) line = [];
      if (this.s.enemyHP > 0 && this.s.playerHP > 0 && this.units('e').length < boardSize) {
        deployGuard(this);
        if (combatKey(this) !== after) line = [];
      }
      boardSize = this.units('e').length;
    }
    if (boardSize < initialSize && this.s.enemyEnergy > 0 && this.s.enemyHP > 0 && this.s.playerHP > 0) {
      this.aiSafe('补充战线', () => this.aiDeployPhase());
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
      const trial = trialGame(g);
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
    g._reserveVanguardSlot = !!guardPlan(g);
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

  function decisiveSkill(g, trySkill, before) {
    const trial = trialGame(g);
    const costBefore = trial.s.enemyEnergy;
    if (!trySkill(trial)) return null;
    const loss = before.foes - trial.units('p').length;
    if (trial.s.playerHP > 0 && (loss <= 0 || trial.units('e').length < before.allies)) return null;
    const cost = costBefore - trial.s.enemyEnergy;
    const opensLane = before.guards && !trial.guards('p').length;
    const ready = trial.units('e').filter(u => u.ready && !u.stunnedThisTurn).length;
    const value = score(trial) - before.score - cost * 3 + (opensLane ? ready * 2 : 0);
    return value >= 6 ? {trySkill, cost, value} : null;
  }

  proto.aiOpeningSkill = function() {
    if (!this.s.enemyEnergy || this.s.enemyHP <= 0 || this.s.playerHP <= 0) return;
    const allies = this.units('e');
    const foes = this.units('p');
    const canHitCommander = allies.some(u => u.card === 19);
    if (!foes.length && !canHitCommander) return;
    const before = {guards: this.guards('p').length, allies: allies.length, foes: foes.length, score: score(this)};
    let best = null;
    const consider = trySkill => {
      const plan = decisiveSkill(this, trySkill, before);
      if (plan && (!best || plan.value > best.value)) best = plan;
    };
    if (this.s.enemyCommander === 'artillery') consider(g => g.commanderSkill('e'));
    for (const unit of allies) {
      // The demolition engineer's skill sacrifices its own unit, so leave it to the regular skill phase.
      if (unit.card === 33) continue;
      for (const [index, skill] of this.skillList(unit).entries()) {
        if (!skill.dynamicCost && skill.cost > this.s.enemyEnergy) continue;
        const targets = skill.target === 'none' ? [null] : skill.target === 'enemy' ?
          foes.map(u => u.uid) : [];
        if (unit.card === 19 && skill.target === 'enemy') targets.push('commander');
        for (const target of targets) {
          if (!this.canSkill('e', unit, index, target)) continue;
          consider(g => g.useSkill('e', unit.uid, target, index));
        }
      }
    }
    if (!best) return;
    const guard = guardPlan(this);
    const clearsBoard = best.value >= 20 && foes.length >= 2 && allies.length >= 2;
    if (best.value > win / 2 || clearsBoard || !guard || this.s.enemyEnergy - best.cost >= guard.cost)
      best.trySkill(this);
  };
})(window.WARPFRONT_45);
