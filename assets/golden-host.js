(function installGoldenHost(api) {
  api.registerArmy('custodes', ({
    unit, tactic, skill, ids, commanders, foe, card, heal, hit, sample,
    hpMax, slots, chief, prefix, proto
  }) => {
    const sun = {hostBranch: 'sun'};
    const sister = {hostBranch: 'sister'};
    const gold = {hostBranch: 'gold'};
    const allies = (g, side) => g.units(side);
    const enemies = (g, side) => g.units(foe(side));
    const allied = (g, side) => allies(g, side).length > 0;
    const opposed = (g, side) => enemies(g, side).length > 0;
    const room = (g, side) => slots(g, side) > 0;
    const linked = (g, side) => allies(g, side).some(u => u.hostLinked);
    const triad = (g, side) => allies(g, side).some(u => u.hostTriad);
    const seal = u => { u.legionSealPending = true; };
    const sealed = u => u.legionSealed || u.legionSealPending;
    const boost = (u, key, amount) => { u[key] = (u[key] || 0) + amount; };
    const healCommander = (g, side, amount) => {
      const key = g.hpKey(side);
      g.s[key] = Math.min(g.s[prefix(side) + 'MaxHP'], g.s[key] + amount);
    };

    function sealStrike(g, side, target) {
      hit(g, side, target, 2);
      if (g.find(foe(side), target.uid)) seal(target);
    }

    function bombard(g, side, amount, sealSurvivors = false) {
      for (const target of enemies(g, side).slice()) {
        hit(g, side, target, amount);
        if (sealSurvivors && g.find(foe(side), target.uid)) seal(target);
      }
    }

    // A formation is derived from the current board. Both summons and ordinary
    // deployments count. Losing the last member of a branch breaks it immediately.
    function updateFormation(g, side) {
      const army = allies(g, side).filter(u => card(u).hostBranch);
      const count = new Set(army.map(u => card(u).hostBranch)).size;
      for (const u of army) {
        u.hostLinked = count >= 2;
        u.hostTriad = count === 3;
      }
    }

    unit('sentry', '太阳哨兵', 1, 2, 1, 1, '联阵时远程+1。', [], {...sun, quality: 'low'});
    unit('shield', '太阳盾兵', 2, 4, 2, 1, '先锋。', [], {...sun, guard: true, quality: 'high'});
    unit('volley', '太阳齐射班', 2, 4, 1, 2, '联阵时远程+1。', [
      skill('集中齐射', 1, '本回合自身远程+2。', (g, side, u) => boost(u, 'legionR', 2))
    ], {...sun, quality: 'medium'});
    unit('seeker', '寂静追猎者', 2, 3, 1, 1, '紧急部署。', [
      skill('缄口', 2, '封印一名敌方单位。', (g, side, u, v) => seal(v), 'enemy')
    ], {...sister, rush: true, quality: 'high'});
    unit('medic', '太阳医护官', 3, 5, 1, 2, '联阵时远程+1。', [
      skill('随军救治', 1, '一名友方步兵恢复3点生命。联阵时改为恢复4点。', (g, side, u, v) => {
        heal(v, u.hostLinked ? 4 : 3);
      }, 'allyInf', (g, side, u, v) => card(v).inf && v.hp < hpMax(v))
    ], {...sun, quality: 'high'});
    unit('prosecutor', '寂静检察官', 3, 6, 2, 2, '联阵时所受技能伤害−1。', [
      skill('无声判决', 2, '对一名敌方单位造成2点技能伤害并封印。', (g, side, u, v) => {
        sealStrike(g, side, v);
      }, 'enemy')
    ], {...sister, quality: 'high'});
    unit('sentinel', '禁军侍卫', 3, 5, 3, 2, '初始护甲1。己方回合结束时，若处于联阵，自身获得1点护甲。',
      [], {...gold, armor: 1, quality: 'high'});
    unit('ensign', '太阳旗卫', 3, 5, 2, 2, '联阵时远程+1。', [
      skill('展开日旗', 2, '所有友方步兵获得1点护甲。', (g, side) => {
        for (const u of allies(g, side)) if (card(u).inf) u.armor++;
      })
    ], {...sun, quality: 'medium'});
    unit('oathblade', '寂静剑誓者', 4, 6, 3, 1, '紧急部署。主动近战攻击被封印的单位时额外造成2点伤害。',
      [], {...sister, rush: true, quality: 'high'});
    unit('carrier', '太阳装甲运兵车', 4, 7, 2, 3, '先锋。', [
      skill('前线补员', 2, '召唤一名太阳哨兵。', (g, side) => g.spawn(side, ids.sentry, true), 'none', room)
    ], {...sun, vehicle: true, guard: true, quality: 'high'});
    unit('warden', '禁军盾卫', 4, 7, 3, 1, '先锋。初始护甲2。',
      [], {...gold, armor: 2, guard: true, quality: 'high'});
    unit('purifier', '寂静焚巫者', 4, 6, 2, 3, '联阵时所受技能伤害−1。', [
      skill('焚净', 3, '敌方全体战场单位受到2点技能伤害。', (g, side) => bombard(g, side, 2), 'none', opposed)
    ], {...sister, quality: 'high'});
    unit('eagle', '禁军苍鹰', 5, 6, 3, 2, '紧急部署。', [
      skill('凌空俯冲', 1, '本回合自身远程+2。', (g, side, u) => boost(u, 'legionR', 2))
    ], {...gold, rush: true, quality: 'high'});
    unit('artillery', '太阳重炮车', 5, 7, 1, 5, '联阵时远程+1。', [
      skill('定点轰击', 2, '一名敌方单位受到4点技能伤害。', (g, side, u, v) => hit(g, side, v, 4), 'enemy')
    ], {...sun, vehicle: true, quality: 'medium'});
    unit('prefect', '禁军近卫官', 5, 8, 4, 2, '初始护甲1。', [
      skill('并肩作战', 2, '指定友方单位本回合近战+2。若目标属于另一支部队，额外获得2点护甲。',
        (g, side, u, v) => {
          boost(v, 'legionM', 2);
          if (card(v).hostBranch && card(v).hostBranch !== card(u).hostBranch) v.armor += 2;
        }, 'ally')
    ], {...gold, armor: 1, quality: 'high'});
    unit('dame', '寂静骑士长', 5, 8, 4, 2, '联阵时所受技能伤害−1。', [
      skill('断绝回响', 3, '随机封印至多两名尚未被封印的不同敌方单位。', (g, side) => {
        sample(enemies(g, side).filter(u => !sealed(u))).forEach(seal);
      }, 'none', (g, side) => enemies(g, side).some(u => !sealed(u)))
    ], {...sister, quality: 'high'});
    unit('vexilla', '禁军御旗使', 6, 10, 4, 3, '己方回合结束时，若处于联阵，随机两名其他友方单位各获得1点护甲。目标不足时按实际数量结算。',
      [], {...gold, quality: 'high'});
    unit('rider', '禁军黎明骑手', 6, 8, 3, 4, '紧急部署。', [
      skill('黎明突击', 1, '本回合自身近战+2。', (g, side, u) => boost(u, 'legionM', 2))
    ], {...gold, rush: true, vehicle: true, quality: 'high'});
    unit('iron', '禁军铁卫', 7, 12, 5, 3, '先锋。受到的伤害−1，最低为1。',
      [], {...gold, guard: true, reduction: true, quality: 'high'});
    unit('aegis', '禁军神盾无畏', 8, 15, 7, 4, '先锋。初始护甲3。', [
      skill('重启护盾', 3, '自身恢复5点生命。', (g, side, u) => heal(u, 5))
    ], {...gold, armor: 3, guard: true, vehicle: true, quality: 'high'});
    unit('corona', '禁军日冕重坦', 9, 17, 3, 8, '联阵时近战+1。', [
      skill('日冕爆发', 3, '一名敌方单位受到7点技能伤害。', (g, side, u, v) => hit(g, side, v, 7), 'enemy')
    ], {...gold, vehicle: true, quality: 'high'});
    unit('praetorian', '万夫长近卫', 11, 22, 9, 4, '初始护甲4。', [
      skill('金色远征', 4, '所有友方单位本回合近战与远程+2。三军齐聚时全体额外获得2点护甲。', (g, side) => {
        const united = triad(g, side);
        for (const u of allies(g, side)) {
          boost(u, 'legionAll', 2);
          if (united) u.armor += 2;
        }
      })
    ], {...gold, armor: 4, quality: 'high'});

    tactic('beacon', '太阳信标', 1, '从当前允许抽取的牌中抽取一张单位卡。', null,
      (g, side) => g.draw(side, {unitsOnly: true}));
    tactic('silence', '静默领域', 2, '指定一名敌方单位受到2点技能伤害并被封印。', 'enemy', sealStrike);
    tactic('formation', '御前列阵', 2, '一名友方单位获得3点护甲，若为禁军则改为4点。', 'ally',
      (g, side, u) => { u.armor += card(u).hostBranch === 'gold' ? 4 : 3; });
    tactic('salvo', '日耀齐射', 3, '对一名敌方单位造成4点技能伤害。联阵时改为5点。', 'enemy',
      (g, side, u) => hit(g, side, u, linked(g, side) ? 5 : 4));
    tactic('oath', '守望誓约', 3, '一名友方单位恢复4点生命，本回合近战与远程+2。', 'ally',
      (g, side, u) => {
        heal(u, 4);
        boost(u, 'legionAll', 2);
      });
    tactic('muster', '三军会师', 4, '依次召唤一名太阳盾兵和一名寂静检察官，受战场空位限制。', null,
      (g, side) => {
        g.spawn(side, ids.shield, true);
        if (room(g, side)) g.spawn(side, ids.prosecutor, true);
      }, room);
    tactic('rampart', '皇城壁垒', 5, '所有友方单位获得2点护甲，己方指挥官恢复2点生命。', null,
      (g, side) => {
        allies(g, side).forEach(u => { u.armor += 2; });
        healCommander(g, side, 2);
      });
    tactic('judgment', '天穹裁决', 6, '对所有敌方战场单位造成4点技能伤害。三军齐聚时额外封印存活目标。', null,
      (g, side) => bombard(g, side, 4, triad(g, side)), opposed);

    commanders.helian = {
      name: '盾卫统帅·赫利安', hp: 41, m: 3, r: 2, cost: 3,
      passive: '金甲卫队：每个己方回合首个从手牌部署的禁军获得2点护甲。',
      skill: '坚守宫门：所有友方单位获得2点护甲。联阵时全军本回合近战+1。冷却2回合。',
      valid: allied,
      run(g, side) {
        const active = linked(g, side);
        for (const u of allies(g, side)) {
          u.armor += 2;
          if (active) boost(u, 'legionM', 1);
        }
      }
    };
    commanders.veyra = {
      name: '静默女爵·维拉', hp: 39, m: 4, r: 2, cost: 2, target: 'enemy',
      passive: '无声誓言：每个己方回合首个从手牌部署的寂静修女使己方指挥官恢复1点生命并获得1点护甲。',
      skill: '寂静敕令：一名敌方单位受到2点技能伤害并被封印。冷却2回合。',
      run: sealStrike
    };
    commanders.seviro = {
      name: '太阳元帅·塞维洛', hp: 40, m: 2, r: 4, cost: 2,
      passive: '重装方阵：每个己方回合首个从手牌部署的太阳辅助军获得1点护甲。',
      skill: '增援宫墙：召唤一名太阳盾兵。冷却2回合。',
      valid: room,
      run(g, side) { g.spawn(side, ids.shield, true); }
    };

    const spawn = proto.spawn;
    proto.spawn = function(side, id, token) {
      const u = spawn.call(this, side, id, token);
      if (!u || !card(u).hostBranch) return u;
      updateFormation(this, side);
      const key = prefix(side) + 'HostDeploymentTurn';
      if (token || this.s[key] === this.s.turn) return u;
      const leader = chief(this, side);
      const branch = card(u).hostBranch;
      if (leader === 'helian' && branch === 'gold') {
        u.armor += 2;
      } else if (leader === 'veyra' && branch === 'sister') {
        this.s[this.armorKey(side)]++;
        healCommander(this, side, 1);
      } else if (leader === 'seviro' && branch === 'sun') {
        u.armor++;
      } else {
        return u;
      }
      this.s[key] = this.s.turn;
      this.log(this.leader(side).name + '的部署被动生效。');
      return u;
    };

    // Both normal damage and direct HP losses invoke this hook after removing
    // the unit, before subsequent casualties or retaliation are processed.
    const onDeath = proto.orkDeath;
    proto.orkDeath = function(side) {
      onDeath.call(this, side);
      if (this.s[prefix(side) + 'Faction'] === 'custodes') updateFormation(this, side);
    };

    const unitPower = proto.unitPower;
    proto.unitPower = function(u, side, mode) {
      const power = unitPower.call(this, u, side, mode);
      if (!u.hostLinked) return power;
      const branch = card(u).hostBranch;
      const enhanced = (branch === 'sun' && mode === '远程') ||
        (branch === 'gold' && mode === '近战' && !u.forceMeleeZero);
      return power + Number(enhanced);
    };

    const shield = proto.legionShield;
    proto.legionShield = function(u, damage, mode) {
      if (mode === '技能' && u.hostLinked && card(u).hostBranch === 'sister' && !u.damageReductionDisabled) {
        damage = Math.max(0, damage - 1);
      }
      return shield.call(this, u, damage, mode);
    };

    const attackBonus = proto.legionAttackBonus;
    proto.legionAttackBonus = function(side, actor, target, mode) {
      const bonus = attackBonus.call(this, side, actor, target, mode);
      return bonus + (actor?.card === ids.oathblade && mode === '近战' && sealed(target) ? 2 : 0);
    };

    const finish = proto.finishOrkSide;
    proto.finishOrkSide = function(side) {
      finish.call(this, side);
      if (this.s[prefix(side) + 'Faction'] !== 'custodes') return;
      const army = allies(this, side);
      if (triad(this, side)) {
        this.s[this.armorKey(side)] += 2;
        this.log('三军齐聚，' + this.leader(side).name + '获得2点护甲。');
      }
      for (const u of army) {
        if (!u.hostLinked) continue;
        if (u.card === ids.sentinel) u.armor++;
        if (u.card === ids.vexilla) sample(army.filter(v => v !== u)).forEach(v => v.armor++);
      }
    };
  }, {
    sentry:'recon', volley:'ranged', seeker:'control', medic:'medical', prosecutor:'control',
    ensign:'support', oathblade:'elite', carrier:'transport', purifier:'areaFire', eagle:'airstrike',
    artillery:'artillery', prefect:'support', dame:'control', vexilla:'command', rider:'heavy',
    aegis:'armor', corona:'heavyRanged', praetorian:'elite', beacon:'support', silence:'control',
    formation:'defense', salvo:'artillery', oath:'support', rampart:'defense', judgment:'areaFire'
  });
})(window.WARPFRONT_45);
