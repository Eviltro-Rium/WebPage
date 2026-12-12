/* Furry Battle browser engine — a standalone port of the Swing turn loop. */
(function () {
  const C=['RED','YELLOW','BLUE','GREEN'];
  const M=new Proxy({},{get(t,n){let m=CharacterRegistry.get(n);return m?[m.hp,m.type,m.passive]:undefined}});
  const Combat=window.FurryGame||{};
  const Card=Combat.Card;
  const CombatDeck=Combat.CombatDeck;
  const CombatState=Combat.CombatState;
  if(!Card||!CombatDeck||!CombatState)throw new Error('Combat protocol modules must load before engine.js');
  const cp=x=>Card.clone(x);
  // Fallback used by the legacy non-turn-machine settlement path.
  const later=(fn,ms=550)=>Combat.CombatRuntime
    ? Combat.CombatRuntime.schedule(null,fn,ms)
    : setTimeout(fn,ms);
  const num=(color,value,white=false)=>Card.number(color,value,white);
  const item=(color,k)=>Card.item(color,k);
  class Engine{
    constructor(){this.s=null;this.mode=false;this.deck=[];this.discardBottom=[];this.h={player:[],ai:[]};this.events=[];this.ver=0;this.timer=0;this.pendingSettlement=null;this._buffTriggerSeq=0;this._buffTriggerCards=new WeakMap();this._buffTriggerSeen=new Set()}
    chars(){return CharacterRegistry.all().map(m=>({name:m.name,hp:m.hp,type:m.type,passive:m.passive}))}
    character(n,ai=false,definition=null){let m=definition||CharacterRegistry.get(n);  let ch=Object.assign({name:(ai?'AI ': '')+n,hp:m.hp,maxHp:m.hp,burn:0,frozen:false,bleed:0,poison:0,blind:0,iceSeal:0,guard:0,fly:0,parasite:0,thorns:0,thornsTriggersLeft:0,sandblind:0,alive:true,bloodthirst:false,bomb:0,diving:false,scorch:false,hypothermia:0,hypnosis:false,hypnosisArmed:false,sleep:false},m.init());let S=window.FurryGame&&window.FurryGame.StatusService;if(S&&S.ensure)S.ensure(ch);return ch}
    name(x){return x.name.replace(/^AI\d*\s+/,'')}
    makeDeck(){return CombatDeck.makeStandard()}
    start(p,a){
      clearTimeout(this.timer);this.pendingSettlement=null;
      const adapter=this._adapter('1v1');
      const initial=adapter&&adapter.createPiles?adapter.createPiles():CombatDeck.createStandard();
      this.deck=initial.deck;this.discardBottom=initial.discardBottom;
      this.h={player:[],ai:[]};this.events=[];
      this.s=adapter&&adapter.createState?adapter.createState({
        discardTop:initial.discardTop,
        player:this.character(p),
        ai:this.character(a,true)
      }):CombatState.create({discardTop:initial.discardTop,player:this.character(p),ai:this.character(a,true)});
      this.draw('player',5);this.draw('ai',5);let _hands=this.handCounts();
      this.silentDraws(function(){this.turnStart('player')});this.emitDrawDiff(_hands);return this.state()
    }
    state(){return CombatState.project(this,{legalHand:this._computeLegalHand()})}
    _computeLegalHand(){
      if(!this.s)return null;
      const p=this.s.phase;
      // Follow-up skill phases also select from the hand. Keep their mask in
      // the shared engine protocol so every adapter can render the same
      // actionable cards without waiting for a second snapshot.
      if(p==='SAIKI_SIX_JUDGE'||p==='PLAYER_FIVE_CHOICE')
        return (this.h.player||[]).map(c=>!!(c&&c.isNumberCard));
      if(p==='PLAYER_DISCARD'&&this.s.pendingHandDiscard){
        const pending=this.s.pendingHandDiscard;
        const hand=this.h.player||[];
        if(Array.isArray(pending.legalIndices)){
          const allow=new Set(pending.legalIndices.map(Number));
          return hand.map((_,i)=>allow.has(i));
        }
        if(pending.filter==='colorNumber'){
          return hand.map(c=>!!(c&&c.isNumberCard&&!c.isItemCard&&!c.isBlack&&!c.isWhite&&['RED','YELLOW','BLUE','GREEN'].includes(c.color)));
        }
        return hand.map(c=>!!c);
      }
      if(!this.s.discardTop)return null;
      if(p!=='PLAYER_PLAY'&&p!=='PLAYER_DEFEND')return null;
      if(p==='PLAYER_DEFEND'&&this.s.unblockDefend)return null;
      const def=p==='PLAYER_DEFEND';
      return this.h.player.map(c=>this.legal(c,def));
    }
    _deckPort(){const adapter=this._adapter();if(adapter&&!adapter.sharedDeck)return null;return window.FurryGame&&window.FurryGame.DeckPort&&window.FurryGame.DeckPort.shared}
    _turnMachine(){return window.FurryGame&&window.FurryGame.TurnMachine}
    _mode(){return window.FurryGame&&window.FurryGame.EngineModes}
    _adapter(id){const M=this._mode();if(!M)return null;if(id&&M.adapters&&M.adapters[id])return M.adapters[id];return M.forEngine?M.forEngine(this):M.current(this.s)}
    _shuffleDiscardIntoDeck(){const D=this._deckPort();if(D&&D.shuffleDiscardIntoDeck){D.shuffleDiscardIntoDeck(this);return}return CombatDeck.shuffleDiscardIntoDeck(this)}
    refillDeckIfNeeded(){const D=this._deckPort();if(D&&D.refillIfNeeded){D.refillIfNeeded(this);return}return CombatDeck.refillIfNeeded(this)}
    draw(w,n,animated=false){const D=this._deckPort();const result=D&&D.draw?D.draw(this,w,n,animated):CombatDeck.draw(this,w,n,animated);this._checkInvariants('draw');return result}
    handCounts(){const adapter=this._adapter();const owners=adapter&&adapter.participants||['player','ai'];const counts={};for(const owner of owners)counts[owner]=(this.h[owner]||[]).length;return counts}
    emitDrawDiff(before){const D=this._deckPort();if(D&&D.emitDrawDiff){D.emitDrawDiff(this,before);return}return CombatDeck.emitDrawDiff(this,before)}
    silentDraws(fn){this._suppressDrawAnim=true;try{fn.call(this)}finally{this._suppressDrawAnim=false}}
    discardToBottom(card){const D=this._deckPort();const result=D&&D.discardToBottom?D.discardToBottom(this,card):CombatDeck.discardToBottom(this,card);this._checkInvariants('discard');return result}
    discardWithEvent(card,who='player',extra={}){
      const D=this._deckPort();
      if(D&&D.discard){D.discard(this,card,who,extra);return}
      if(!card)return;
      this.discardToBottom(card,who);
      this.emit('discard',extra.desc||`${who==='player'?'玩家':who==='ai2'?'AI2':'AI'}弃掉${this.cardText(card)}`,card,Object.assign({who,from:'hand',destination:'bottom'},extra))
    }
    discardManyWithEvent(cards,who='player',extra={}){
      const D=this._deckPort();
      if(D&&D.discardMany){D.discardMany(this,cards,who,extra);return}
      let batch=(cards||[]).filter(Boolean);
      if(!batch.length)return;
      for(const card of batch)this.discardToBottom(card,who);
      let label=who==='player'?'玩家':who==='ai2'?'AI2':'AI';
      this.emit('discardMany',extra.desc||`${label}弃掉${batch.length}张牌`,batch[0],Object.assign({who,from:'hand',destination:'bottom',cards:batch.map(c=>Object.assign({},c))},extra))
    }
    _rememberDiscardTopBeforePlayerAttack(){this.s.discardTopBeforePlayerAttack=this.s.discardTop?cp(this.s.discardTop):null;this.s.discardTopOwnerBeforePlayerAttack=this.tableTopOwner||this.s.discardTopOwner||null}
    setDiscardTop(card){if(this.s.discardTop&&!this._skipNextDiscardTop)this.discardToBottom(this.s.discardTop);this._skipNextDiscardTop=false;this.s.discardTop=Card.normalize(card)||Object.assign({},card);this.s.diceRoll=null;const actor=this.s.defOwner||this.s.atkOwner;const owner=actor==='ai2'?'ai2':actor==='ai'?'ai':null;if(owner)this._markBombPlay(owner);this._checkInvariants('setDiscardTop')}
    emit(type,desc,card,extra={}){
      // A revealed card has already reached its real pile/hand. Only its
      // presentation stays on the table until this attack's defense settles.
      if(this.s && type==='reveal'){
        this.s.revealCards=cp((extra.cards&&extra.cards.length?extra.cards:[card]).filter(Boolean));
        this.s.diceRoll=null;
      }
      if(this.s && this.s.atkCard && extra.from==='reveal' && (type==='discard'||type==='discardMany')){
        const move=cp(Object.assign({},extra,{type,desc,card}));
        (this.s.pendingJudgmentMoves||(this.s.pendingJudgmentMoves=[])).push(move);
        extra=Object.assign({},extra,{deferRevealExit:true});
      }
      const createEvent=Combat.CombatEvent&&Combat.CombatEvent.create;
      const make=(payload)=>createEvent?createEvent(payload):Object.assign({},payload);
      if(type!=='playerPlay'&&this.s&&this.s.atkOwner==='player'&&this.s.atkCard&&this._animatedPlayerAttack!==this.s.atkCard){
        this._animatedPlayerAttack=this.s.atkCard;
        let playId=++this.ver;
        this.events.push(make({id:playId,type:'playerPlay',desc:'玩家打出进攻牌',card:this.s.atkCard}));
      }
      let id=++this.ver;
      this.events.push(make(Object.assign({},extra,{id,type,desc,card})));return id
    }
    reveal(desc){const D=this._deckPort();if(D&&D.reveal)return D.reveal(this,desc);let c=this.deck.pop();if(!c)return null;this.s.revealCards=[cp(c)];this.emit('reveal',desc,c,{from:'deck'});return c}
    rollD12(desc='12面骰判定',extra={}){const die=typeof D12==='function'?new D12():null;const value=die?die.roll():1+Math.floor(Math.random()*12);if(this.s)this.s.diceRoll={sides:12,value,desc};this.emit('diceRoll',`${desc}：${value}`,null,Object.assign({kind:'d12',sides:12,value},extra));return value}
    effective(c){return c.chosenColor||c.color}
    /** 冷冻：无法防御有效颜色为蓝色的攻击（含白/黑牌指定为蓝）。 */
    _buffTriggerKey(entity, kind, card){
      if(!this._buffTriggerCards)this._buffTriggerCards=new WeakMap();
      if(!this._buffTriggerSeen)this._buffTriggerSeen=new Set();
      // The settlement path may pass a serialized copy of the attack card
      // while the state still holds the canonical card. Use that canonical
      // reference so repeated checks of one attack cannot flash twice.
      const canonicalCard=(this.s&&this.s.atkCard)||card||(this.s&&this.s.discardTop);
      let token;
      if(canonicalCard&&typeof canonicalCard==='object'){
        token=this._buffTriggerCards.get(canonicalCard);
        if(!token){token=`card:${++this._buffTriggerSeq}`;this._buffTriggerCards.set(canonicalCard,token)}
      }else token=`turn:${this.s&&this.s.turn||0}:${this.s&&this.s.atkOwner||''}`;
      const target=this._who(entity);
      return `${token}:${target}:${kind}`;
    }
    _emitBuffTrigger(entity,kind,desc,card){
      if(!entity||!this.s)return;
      const key=this._buffTriggerKey(entity,kind,card);
      if(this._buffTriggerSeen.has(key))return;
      this._buffTriggerSeen.add(key);
      const target=this._who(entity);
      this.emit('buffTrigger',desc||`${this.name(entity)}的${kind}触发`,card||null,{who:target,target,kind});
    }
    _freezeBlocksDefend(defender, atkCard){
      if(!defender||!defender.frozen)return false;
      const card=atkCard||this.s.atkCard||this.s.discardTop;
      const blocked=!!card&&this.effective(card)==='BLUE';
      if(blocked)this._emitBuffTrigger(defender,'freeze',`${this.name(defender)}的[冷冻]触发：无法防御蓝色攻击`,card);
      return blocked;
    }
    /** Enter PLAYER_DEFEND; freeze+blue forces unblockDefend like skill unblock.
     *  催眠只在角色自己的进攻阶段结束、切换到对手进攻阶段时转化；
     *  防御入口本身不再改变状态，避免对手打出第一张牌后才转化。
     *  部分怪物（冻洋萨摩耶 4/5/6）会先要求玩家弃1张手牌再进入防御。 */
    _attackWantsDiscardBeforeDefend(card) {
      if (!card) return false;
      let modName = null;
      if (card.borrowedMonster && card.borrowedMonsterName) modName = card.borrowedMonsterName;
      else {
        const attackerKey = this.s && (this.s.atkOwner || this.s.activeAttacker);
        if (attackerKey && attackerKey !== 'player' && this.s[attackerKey]) {
          modName = this.name(this.s[attackerKey]);
        }
      }
      const mod = modName ? this._getAdventureMod(modName) : null;
      return !!(mod && typeof mod.attackDiscardBeforeDefend === 'function' && mod.attackDiscardBeforeDefend(card));
    }
    _beginPlayerDefendFlow(damage, opts = {}) {
      const card = this.s && this.s.atkCard;
      if (this._attackWantsDiscardBeforeDefend(card)) {
        const hand = this.h.player || [];
        if (hand.length) {
          this.s.pendingDiscardBeforeDefend = {
            damage: Math.max(0, Number(damage) || 0),
            unblock: !!opts.unblock,
            freezeBlock: !!opts.freezeBlock
          };
          this.s.phase = 'PLAYER_DISCARD';
          this.s.busy = false;
          this.s.forcedDiscard = false;
          this.s.selectedCard = -1;
          this.s.selectedCards = [];
          this.emit('desc', '请弃掉1张手牌后再防御');
          return true;
        }
        this.emit('desc', '无手牌可弃，直接进入防御');
      }
      return this._enterPlayerDefend(damage, opts);
    }
    _finishDiscardBeforeDefend() {
      const pending = this.s && this.s.pendingDiscardBeforeDefend;
      if (!pending) return false;
      this.s.pendingDiscardBeforeDefend = null;
      this.s.forcedDiscard = false;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      return this._enterPlayerDefend(pending.damage, {
        unblock: !!pending.unblock,
        freezeBlock: !!pending.freezeBlock
      });
    }
    _hypothermiaDiscardShouldWait() {
      if (!this.s) return false;
      if (this.pendingSettlement) return true;
      if (this.s.busy) return true;
      const phase = this.s.phase;
      return phase === 'AI_DEFEND' || phase === 'AI_TURN' || phase === 'AI2_TURN' || phase === 'GUARD_CHOICE';
    }
    _queuePlayerHypothermiaDiscard() {
      const hand = (this.h && this.h.player) || [];
      if (!hand.length) {
        this.emit('desc', '[失温]达到2层，但没有手牌可弃');
        return;
      }
      this.s.pendingHypothermiaDiscard = true;
      this.s.forcedDiscard = true;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      this.emit('desc', '[失温]达到2层，必须弃掉1张牌');
      if (this._hypothermiaDiscardShouldWait()) return;
      this._openHypothermiaDiscardIfPending('PLAYER_PLAY');
    }
    _openHypothermiaDiscardIfPending(resumePhase) {
      if (!this.s || !this.s.pendingHypothermiaDiscard) return false;
      const hand = (this.h && this.h.player) || [];
      if (!hand.length) {
        this.s.pendingHypothermiaDiscard = false;
        this.s.forcedDiscard = false;
        this.s.hypothermiaDiscardResume = null;
        return false;
      }
      this.s.hypothermiaDiscardResume = resumePhase || this.s.hypothermiaDiscardResume || 'PLAYER_PLAY';
      this.s.phase = 'PLAYER_DISCARD';
      this.s.busy = false;
      this.s.forcedDiscard = true;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      return true;
    }
    _finishHypothermiaDiscard() {
      const resume = this.s.hypothermiaDiscardResume || 'PLAYER_PLAY';
      this.s.pendingHypothermiaDiscard = false;
      this.s.hypothermiaDiscardResume = null;
      this.s.forcedDiscard = false;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      this.emit('desc', '[失温]已弃掉1张牌');
      if (resume === 'START_AI_TURN') return this.startAITurn();
      if (resume === 'END_AI_TURN') return this.endAi();
      if (resume === 'AI_TURN' || resume === 'AI2_TURN') return this.continueAIAttack();
      this.s.phase = 'PLAYER_PLAY';
      this.s.busy = false;
      return this.check();
    }
    _finishKrakenDefendDiscard() {
      this.s.pendingKrakenDefendDiscard = false;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      this.emit('desc', '已弃掉1张手牌');
      if (this._openHypothermiaDiscardIfPending('PLAYER_PLAY')) return this.check();
      this.s.phase = 'PLAYER_PLAY';
      this.s.busy = false;
      return this.check();
    }
    _openSerenitySixDiscardIfPending() {
      if (!this.s || !this.s.pendingSerenitySixDiscard) return false;
      const hand = (this.h && this.h.player) || [];
      if (!hand.length || this._allEnemiesDead()) {
        this.s.pendingSerenitySixDiscard = false;
        return false;
      }
      this.s.phase = 'PLAYER_DISCARD';
      this.s.busy = false;
      this.s.forcedDiscard = true;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      this.emit('desc', 'Serenity 6牌：请选择1张手牌弃掉');
      return true;
    }
    _finishSerenitySixDiscard() {
      this.s.pendingSerenitySixDiscard = false;
      this.s.forcedDiscard = false;
      this.s.selectedCard = -1;
      this.s.selectedCards = [];
      this.emit('desc', 'Serenity 6牌：已弃掉1张手牌');
      if (this._openHypothermiaDiscardIfPending('START_AI_TURN')) return this.check();
      if (!this._allEnemiesDead()) return this.startAITurn();
      this.s.phase = 'PLAYER_PLAY';
      this.s.busy = false;
      return this.check();
    }
    _afterPlayerAttackSettled(forceEnd) {
      if (forceEnd) this.s.hypothermiaDiscardResume = 'START_AI_TURN';
      this.afterAttack();
      if (forceEnd && !this.s.pendingHypothermiaDiscard && !this.s.pendingKrakenDefendDiscard && !this.s.pendingSerenitySixDiscard && !this._allEnemiesDead()) this.startAITurn();
    }
    _enterPlayerDefend(damage, {unblock=false, freezeBlock=false}={}){
      const blocked=!!(unblock||freezeBlock);
      const player=this.s.player;
      if(!blocked&&player&&player.sleep){
        this.emit('desc','你处于[沉睡]，无法打出防御牌');
        this.s.phase='AI_TURN';this.s.busy=true;
        this.deferSettlement('AI_ATTACK',damage,0);
        return true;
      }
      this.s.unblockDefend=blocked;
      if(freezeBlock&&!unblock)this.emit('desc','冷冻状态无法防御蓝色攻击');
      if(blocked&&damage&&this.s.pendingAttack&&this.s.pendingAttack.isDrain){
        this.s.phase='AI_TURN';this.s.busy=true;
        this.deferSettlement('AI_ATTACK',damage,0);
        return true;
      }
      if(blocked&&damage&&this.playerNeedsAvoidChoice()){this.askGuard(damage);return true}
      this.s.phase='PLAYER_DEFEND';this.s.busy=false;
      return false;
    }
    _who(x){
      if(!x||!this.s)return 'ai';
      if(x===this.s.player)return 'player';
      // Prefer ai2 when 1v2 swap aliases s.ai onto s.ai2, otherwise _who
      // would resolve the acting NPC as 'ai' and apply fly/guard to the other one.
      if(this.s.ai2&&x===this.s.ai2)return 'ai2';
      if(this.s.ai&&x===this.s.ai)return 'ai';
      return 'ai'
    }
    _incomingNpcKey(){
      if(this.s&&(this.s.atkOwner==='ai'||this.s.atkOwner==='ai2'))return this.s.atkOwner;
      if(this.s&&this.s.is1v2&&typeof this._curAI==='function')return this._curAI();
      return 'ai';
    }
    cardText(c){
      if (c.trophyWhite) return '战利白卡';
      const color = ({RED:'红',YELLOW:'黄',BLUE:'蓝',GREEN:'绿',WHITE:'白',BLACK:'黑'})[c.color] || '';
      if (c.drawTwo) return color + '+2';
      if (c.drawThree) return color + '+3';
      if (c.potion) return color + '色药水';
      if (c.isBlack) return '黑牌';
      if (c.isItemCard) return c.isWhite ? '白色道具牌' : '道具牌';
      return color + c.value;
    }
    colorName(c){return({RED:'红色',YELLOW:'黄色',BLUE:'蓝色',GREEN:'绿色',BLACK:'黑色',WHITE:'白色'})[c]||'当前颜色'}
    chooseAIColor(){let counts=Object.fromEntries(C.map(x=>[x,0]));for(const card of this.h.ai){let color=this.effective(card);if(C.includes(color))counts[color]++}return C.reduce((a,b)=>counts[b]>counts[a]?b:a)}
    setAIWildColor(card,top,announce=true){if(card.isBlack)card.chosenColor=this.chooseAIColor();else if(card.isWhite)card.chosenColor=this.effective(top);if(announce)this.announceAIColor(card)}
    announceAIColor(card){if(card.isBlack||card.isWhite)this.emit('colorChoice',`AI指定${({RED:'红色',YELLOW:'黄色',BLUE:'蓝色',GREEN:'绿色'})[card.chosenColor]}`,card)}
    aiContext(extra={}){let a=this.s.ai,o=this.s.player,hand=this.h.ai||[],oppHand=this.h.player||[],countStatuses=(entity,polarity,fallback)=>{const registry=Combat.StatusRegistry,defs=registry&&registry[polarity];return defs?defs.reduce((sum,def)=>sum+registry.amount(entity,def.id),0):fallback},debuffCount=countStatuses(a,'debuffs',(a.burn||0)+(a.bleed||0)+(a.poison||0)+(a.frozen?1:0)),oppDebuffCount=countStatuses(o,'debuffs',(o.burn||0)+(o.bleed||0)+(o.poison||0)+(o.frozen?1:0)),chaos=(a.chaos_red?1:0)+(a.chaos_yellow?1:0)+(a.chaos_blue?1:0)+(a.chaos_green?1:0),incoming=extra.incomingDamage||0,_ns=0,_mn=0;for(const q of hand){if(q.isNumberCard){_ns+=q.value>0?q.value:0;if(q.value>_mn)_mn=q.value;}}return Object.assign({name:this.name(a),self:a,opponent:o,hand,opponentHand:oppHand,mode:this.s.isLord?'lord':this.s.is1v2?'1v2':'1v1',turn:this.s.turn||1,debuff:debuffCount>0,debuffCount,oppDebuffCount,full:a.hp>=a.maxHp,missingHp:Math.max(0,a.maxHp-a.hp),hpPct:Math.floor(a.hp*100/a.maxHp),oppHpPct:Math.floor(o.hp*100/o.maxHp),guard:a.guard||0,oppGuard:o.guard||0,burn:a.burn||0,bleed:a.bleed||0,poison:a.poison||0,frozen:!!a.frozen,oppBurn:o.burn||0,oppBleed:o.bleed||0,oppPoison:o.poison||0,oppFrozen:!!o.frozen,handSize:hand.length,oppHand:oppHand.length,numberSum:_ns,maxNumber:_mn,chaos:chaos>0,chaosCount:chaos,chaos_red:!!a.chaos_red,chaos_yellow:!!a.chaos_yellow,chaos_blue:!!a.chaos_blue,chaos_green:!!a.chaos_green,incomingDamage:incoming,lethal:incoming>=a.hp},extra)}
    aiSkip(name,c,x,phase='attack'){if(c.isItemCard)return false;let m=AIRegistry.get(name);return m?!!m.skip(this,c,x,phase):false}
    baseAttackScore(c,top,x){
      if(c.magic||c.magicColor==='purple')return 100;
      if(c.greenMagic||c.magicColor==='green')return 90;
      if(c.potion)return x.missingHp>=5?72:x.missingHp>0?48:4;
      if(c.superPurify){
        if(x.debuffCount>=3)return 76;
        if(x.oppGuard>=3)return 70;
        if(x.debuffCount)return 58;
        if(x.oppGuard)return 52;
        return 5
      }
      if(c.purify)return x.debuffCount>=2?64:x.debuffCount?54:5;
      if(c.drawThree)return x.handSize<=2?62:x.handSize<=4?46:24;
      if(c.drawTwo)return x.handSize<=3?56:36;
      if(c.swapHand){
        if(x.handSize<=2&&x.oppHand>=4)return 68;
        if(x.handSize<x.oppHand)return 54;
        return 6
      }
      if(c.shuffleToDeck)return this.discardBottom.length>=10?42:10;
      if(c.isBlack)return 14;
      if(c.isWhite)return 12;
      if(this.aiSkip(x.name,c,x,'attack'))return -100;
      let color=this.effective(c)===this.effective(top),number=c.value===top.value;
      if(!color&&!number)return -100;
      return(color?22:17)+c.value*2
    }
    aiAttackScore(c,top){let x=this.aiContext();if(c.isItemCard){if(this.s.isAdventure&&this._getAdventureMod(x.name)){if(c.magic||c.magicColor==='purple')return 200;if(c.greenMagic||c.magicColor==='green')return 190}return this.baseAttackScore(c,top,x)}if(this.aiSkip(x.name,c,x,'attack'))return-100;let m=AIRegistry.get(x.name),role=m?m.attackScore(this,c.value,c,x):null;return role!=null?role:this.baseAttackScore(c,top,x)}
    chooseAIPlay(top){let best=null,score=-Infinity;for(const c of this.h.ai){if(!this.legal(c))continue;let s=this.aiAttackScore(c,top);if(s>score){score=s;best=c}}return score<=-100?null:best}
    aiDefendLegal(c,top,x){
      if (!Card.matchesTop(c, top)) return false;
      if (c.superPurify) return x.debuff || x.oppGuard > 0;
      if (c.purify) return x.debuff;
      if (c.isItemCard || c.value <= 2) return true;
      const mod = this.s.isAdventure && this._getAdventureMod(this.name(this.s.ai));
      return !!(mod && mod.canDefendHigh && c.value <= 5);
    }
    baseDefendScore(c,top,x){
      if(c.magic||c.magicColor==='purple')return 100;
      if(c.greenMagic||c.magicColor==='green')return 90;
      if(c.potion)return x.missingHp>=5||x.lethal?78:x.missingHp?52:4;
      if(c.superPurify){
        if(x.debuffCount>=2)return 72;
        if(x.oppGuard>=3)return 58;
        if(x.debuff||x.oppGuard)return 50;
        return 5
      }
      if(c.purify)return x.debuffCount>=2?66:x.debuff?55:5;
      if(c.drawThree)return x.handSize<=2?58:38;
      if(c.drawTwo)return x.handSize<=3?52:34;
      if(c.swapHand)return x.handSize<x.oppHand?48:6;
      if(c.shuffleToDeck)return this.discardBottom.length>=10?34:8;
      if(c.isBlack)return 18;
      if(c.isWhite)return 22;
      if(!this.aiDefendLegal(c,top,x))return -100;
      return(x.lethal?18:0)+28+(4-c.value)*6
    }
    aiDefendScore(c,top,incomingDamage=0){let x=this.aiContext({incomingDamage});if(c.isItemCard)return this.baseDefendScore(c,top,x);if(this.aiSkip(x.name,c,x,'defense'))return-100;let m=AIRegistry.get(x.name),role=m?m.defendScore(this,c.value,c,top,x):null;return role!=null?role+(x.lethal?12:0):this.baseDefendScore(c,top,x)}
    _getAdventureMod(name){let R=window.AdventureRegistry;if(!R)return null;return R.getMonster(name)||R.getBoss(name)}
    /** DesertHyena [嘲弄]: living enemy keys for adventure mock roll/clear. */
    _adventureEnemyKeys(){
      if(!this.s)return[];
      if(this.s.is1v2)return['ai','ai2'].filter(k=>this.s[k]&&this.s[k].alive);
      return(this.s.ai&&this.s.ai.alive)?['ai']:[];
    }
    /** Roll once when hyena ENTERS the whole defend phase (player attack phase starts); attach tauntMark. */
    _rollAdventureDefendPhaseMocks(){
      if(!this.s||!this.s.isAdventure)return;
      for(const key of this._adventureEnemyKeys()){
        const defender=this.s[key];
        const mod=this._getAdventureMod(this.name(defender));
        if(mod&&typeof mod.onEnterDefendPhase==='function')mod.onEnterDefendPhase(this,defender);
      }
    }
    /** Clear mock color + tauntMark when hyena ENTERS its attack phase (leaves defend). */
    _clearAdventureDefendPhaseMock(entity){
      if(!entity)return;
      const mod=this._getAdventureMod(this.name(entity));
      if(mod&&typeof mod.clearDefendPhaseMock==='function'){mod.clearDefendPhaseMock(this,entity);return}
      const had=!!(entity.tauntMark||entity.mockAttackColor);
      entity.mockAttackColor=null;
      const S=window.FurryGame&&window.FurryGame.StatusService;
      if(S)S.set(entity,'taunt',false);else entity.tauntMark=false;
      if(had)this.emit('buff','-[嘲弄]',null,{who:this._who(entity),kind:'taunt',stacks:0});
    }
    _clearAllAdventureDefendPhaseMocks(){
      if(!this.s||!this.s.isAdventure)return;
      for(const key of this._adventureEnemyKeys())this._clearAdventureDefendPhaseMock(this.s[key]);
      // Also clear dead/stale entities that may still hold the mark.
      for(const key of (this.s.is1v2?['ai','ai2']:['ai'])){
        if(this.s[key]&&(this.s[key].tauntMark||this.s[key].mockAttackColor))this._clearAdventureDefendPhaseMock(this.s[key]);
      }
    }
    /** Check-only: nullify player attack if its color matches the already-chosen mock color. Does NOT re-roll. */
    _applyAdventureDefendPhaseMock(defender, attackCard){
      if(!this.s||!this.s.isAdventure||!defender||!attackCard)return false;
      const mocked=defender.mockAttackColor;
      const atkColor=attackCard.chosenColor||attackCard.color;
      if(mocked&&atkColor===mocked){
        this.emit('desc',defender.name+'[嘲弄]：'+(this.colorName?this.colorName(atkColor):atkColor)+'进攻技能变为空，跳过防御',attackCard);
        return true;
      }
      return false;
    }
    _chooseAIDefendAdventure(hand,top,incomingDamage=0){
      if(!this._getAdventureMod(this.name(this.s.ai)))return null;
      const x=this.aiContext({incomingDamage});
      let best=null,priority=-Infinity;
      for(const c of hand){
        if(!this.aiDefendLegal(c,top,x))continue;
        // 选择防御牌只看出牌资格和优先级，技能效果在打出后结算。
        let score=-Infinity;
        if(c.isItemCard&&(c.magic||c.greenMagic||c.magicColor))score=c.magic||c.magicColor==='purple'?102:101;
        else if(c.isNumberCard)score=c.value;
        else if(c.isItemCard)score=-1;
        if(score>priority){best=c;priority=score}
      }
      return best;
    }
    chooseAIDefend(top,incomingDamage=0){if(this.s.isAdventure){let r=this._chooseAIDefendAdventure(this.h.ai,top,incomingDamage);if(this._getAdventureMod(this.name(this.s.ai)))return r}let x=this.aiContext({incomingDamage}),best=null,score=-Infinity;for(const c of this.h.ai){if(!this.aiDefendLegal(c,top,x))continue;let s=this.aiDefendScore(c,top,incomingDamage);if(s>score){score=s;best=c}}return score<=-100?null:best}
    aiKeepScore(c){
      let x=this.aiContext(),m=AIRegistry.get(x.name),role=m?m.keepScore(this,c,x):null;
      if(role!=null)return role;
      if(c.superPurify)return 72;
      if(c.potion)return 68;
      if(c.drawThree)return 62;
      if(c.drawTwo)return 58;
      if(c.purify)return 54;
      if(c.swapHand)return 48;
      if(c.shuffleToDeck)return 44;
      if(c.isBlack)return 42;
      if(c.isWhite)return 38+Math.max(0,c.value);
      return 24+Math.max(0,c.value)*4
    }
    chooseAIDiscard(hand=this.h.ai){let worst=-1,score=Infinity;for(let i=0;i<hand.length;i++){let value=this.aiKeepScore(hand[i]);if(value<score){score=value;worst=i}}return worst}
    defenseJudge(owner,card,incoming){let defender=this.s[owner],opponentKey=owner==='player'?(this.s.is1v2&&this.s.atkOwner&&this.s.atkOwner!=='player'?this.s.atkOwner:'ai'):'player',opponent=this.s[opponentKey],name=this.name(defender),v=card.value;if(!(name==='Serenity'&&v===0))return null;let r=this.reveal(`${name} ${v}牌防御判定`,owner);if(!r)return{remaining:incoming};let remaining=incoming;
      if(name==='Serenity'){remaining=0;let yellow=this.effective(r)==='YELLOW';if(yellow){this.s.serenityHalfTarget=opponentKey;this.emit('desc','Serenity 0牌判定黄牌：防御伤害，攻防结束后进攻方生命减半')}else{this.cancelAttackDebuffs(owner,false);this.emit('desc','Serenity 0牌判定非黄牌：免疫所有伤害和debuff')}this.discardWithEvent(r,owner,{from:'reveal',faceUp:true,desc:`Serenity 0牌将${this.cardText(r)}置于弃牌库底`})}
      return{remaining}}
    opponentHandSkill(name,value){
      const policy=Combat.OpponentHandPolicy;
      return policy&&typeof policy.isSkill==='function'
        ? policy.isSkill(name,value)
        : (name==='Chan'&&value===5)||(name==='Saiki'&&value===4)||(name==='Moze'&&value===3)||(name==='Leon'&&value===5);
    }
    /** Resolve the target hand and select the interaction strategy. */
    opponentHandTarget(pending={}){
      const policy=Combat.OpponentHandPolicy;
      const targetKey=policy&&typeof policy.targetKey==='function'
        ? policy.targetKey(this,pending)
        : (this.s.is1v2?(this.s.attackTarget||'ai'):'ai');
      this.s.opponentHandTarget=targetKey;
      return targetKey;
    }
    resolveOpponentHandSkill(p){
      if(!p)throw Error('当前没有待处理的对手手牌技能');
      p=Object.assign({},p,{owner:p.owner||((this.s&&this.s.atkOwner)||'player')});
      const targetKey=this.opponentHandTarget(p);
      const target=this.s[targetKey],hand=this.h[targetKey]||[];
      this.s.pendingOpponentSkill=p;
      this.s.selectedAICard=-1;
      if(!hand.length)return this.opponentEmpty(p);
      const policy=Combat.OpponentHandPolicy;
      if(policy&&typeof policy.strategy==='function'&&policy.strategy(this,p)==='player'){
        this.s.phase='OPPONENT_CARD_CHOICE';
        this.s.busy=false;
        this.emit('desc',`${p.name} ${p.value}牌：请选择${target&&target.name||'对手'}的一张手牌并确认`,p.attackCard);
        return this.state();
      }
      return this.resolveOpponentSkillRandom(p);
    }
    /** Resolve a skill by choosing a card with the shared runtime RNG. */
    resolveOpponentSkillRandom(p){
      if(!p)throw Error('当前没有待处理的对手手牌技能');
      const targetKey=this.opponentHandTarget(p);
      const target=this.s[targetKey],hand=this.h[targetKey]||[];
      if(!hand.length)return this.opponentEmpty(p);
      const policy=Combat.OpponentHandPolicy;
      const index=policy&&typeof policy.randomIndex==='function'
        ? policy.randomIndex(this,hand.length)
        : Math.floor((Combat.CombatRuntime&&typeof Combat.CombatRuntime.random==='function'?Combat.CombatRuntime.random():Math.random())*hand.length);
      this.s.selectedAICard=index;
      this.s.busy=false;
      this.emit('desc',`${p.name} ${p.value}牌：系统随机抽取${target&&target.name||'对手'}一张手牌`,p.attackCard);
      return this.resolveOpponentHandCard();
    }
    /** Choose a visible opponent card in Adventure, without removing it yet. */
    chooseOpponentCard(index,confirm=false){
      const s=this.s;
      if(!s||!s.isAdventure||s.phase!=='OPPONENT_CARD_CHOICE')throw Error('当前不能选择对手手牌');
      const targetKey=s.opponentHandTarget||this.opponentHandTarget(s.pendingOpponentSkill||{});
      const hand=this.h[targetKey]||[];
      const i=Number(index);
      if(!Number.isInteger(i)||i<0||i>=hand.length)throw Error('无效的对手手牌');
      s.opponentHandTarget=targetKey;
      s.selectedAICard=!confirm&&s.selectedAICard===i?-1:i;
      return confirm?this.resolveOpponentHandCard():this.state();
    }
    finishOpponentAttack(p,d,skip=false,unblock=false){this.s.pendingOpponentSkill=null;this.s.opponentHandTarget=null;return this.gateAdventureAttackMod(p.attackCard,d,skip,unblock)}
    opponentEmpty(p){let d=p.name==='RedFlag'&&p.value===5?3:0,skip=false;const targetKey=this.opponentHandTarget(p||{}),target=this.s[targetKey];if(p.name==='Chan'&&p.value===5)d=6;if(p.name==='Saiki'&&p.value===4)d=4;if(p.name==='Leon'&&p.value===5){d=6;if(target)this.burn(target,2)}if(p.name==='Moze'&&p.value===3){const before=this.s.player.hp;this.heal(this.s.player,2);this.addGuard(this.s.player,2);skip=true;this.emit('desc',`Moze 3牌：对手无手牌，恢复${this.s.player.hp-before}点生命并获得2层守护，跳过防御`,p.attackCard);return this.finishOpponentAttack(p,0,skip,false)}this.emit('desc',`${p.name} ${p.value}牌：对手无手牌${d?`，造成${d}点伤害`:''}${skip?'并跳过防御':''}`,p.attackCard);return this.finishOpponentAttack(p,d,skip,false)}
    gateAdventureAttackMod(card,damage,skip=false,unblock=false,delay=0,opts={}){
      damage=Number(damage)||0;skip=!!skip;unblock=!!unblock;
      const isDrain=!!(opts&&(opts.isDrain||(opts.drain>0)));
      if(isDrain)unblock=true;
      this.s.pendingAttack={damage,unblock,isDrain,skillDamage:opts.skillDamage==null?damage:opts.skillDamage};
      if(opts&&opts.aoeTargets)this.s.pendingAttack.aoeTargets=opts.aoeTargets;
      if(opts&&opts.aoeDamage)this.s.pendingAttack.aoeDamage=opts.aoeDamage;
      if(opts&&opts.aoeFlatBonus)this.s.pendingAttack.aoeFlatBonus=opts.aoeFlatBonus;
      if(opts&&opts.hypothermiaTarget)this.s.pendingAttack.hypothermiaTarget=opts.hypothermiaTarget;
      if(opts&&opts.hypothermiaAmount)this.s.pendingAttack.hypothermiaAmount=opts.hypothermiaAmount;
      this.s.defenseSkipped=!!(skip||unblock||damage<=0);
      this.s.pendingAttackMod={card:cp(card),skip,unblock,delay:delay||0,isDrain};
      if(this.offerRedFlagRedraw())return this.check();
      return this._beginGatedAttack();
    }
    _beginGatedAttack(){
      if(Combat.AttackBuffs)return Combat.AttackBuffs.begin(this);
      return this.continueAfterAttackMod();
    }
    _canOfferOttoCrit(d,unblock){
      return (Number(d)||0)>4
        && !unblock
        && (this.s.player.crit||0)>0;
    }
    _applyOttoCritSpend(d){
      const status = window.FurryGame && window.FurryGame.StatusService;
      if (status) status.remove(this.s.player, 'crit', 1); else this.s.player.crit--;
      if(this.s.pendingAttack)this.s.pendingAttack.unblock=true;
      this.s.defenseSkipped=true;
      this.emit('buff','-1[暴击]',null,{who:'player',kind:'crit',stacks:this.s.player.crit});
      this.emit('desc',`消耗1层暴击，${d}点伤害变为不可防御`);
    }
    _enterCritChoice(d,skip,unblock,card,delay){
      this.s.pendingCritChoice={damage:d,skip:!!skip,unblock:!!unblock,card:card||this.s.atkCard,delay:delay||0};
      this.s.phase='CRIT_CHOICE';
      this.s.busy=false;
      return this.check();
    }
    continueAfterAttackMod(){
      let p=this.s.pendingAttackMod||{};
      let skip=!!p.skip,unblock=!!p.unblock,card=p.card||this.s.atkCard,delay=p.delay||0;
      let d=(this.s.pendingAttack&&this.s.pendingAttack.damage)||0;
      if(this.s.pendingAttack&&this.s.pendingAttack.attackModifier)this.s.attackModBonus=0;
      if(this.s.attackModBonus&&d>0){
        d+=this.s.attackModBonus;
        this.s.pendingAttack.damage=d;
        this.emit('desc','攻击修正+'+this.s.attackModBonus+'点伤害');
        this.s.attackModBonus=0;
      }
      this.s.pendingAttackMod=null;
      if(!p.buffChoiceDone&&!Combat.AttackBuffs&&this._canOfferOttoCrit(d,unblock))return this._enterCritChoice(d,skip,unblock,card,delay);
      return this._finishAfterCritChoice(d,skip,unblock,card,delay);
    }
    resolveAttackBuffChoice(params={}){return Combat.AttackBuffs.resolve(this,params)}
    resolveCritChoice(params={}){
      if(this.s.pendingAttackBuffChoice)return this.resolveAttackBuffChoice({buff:params.use?'crit':null});
      if(this.s.phase!=='CRIT_CHOICE'||!this.s.pendingCritChoice)throw Error('当前没有待处理的暴击选择');
      let p=this.s.pendingCritChoice;
      let d=p.damage,skip=!!p.skip,unblock=!!p.unblock,card=p.card||this.s.atkCard,delay=p.delay||0;
      this.s.pendingCritChoice=null;
      if(params.use){
        if(!this._canOfferOttoCrit(d,unblock))throw Error('当前不能使用暴击');
        this._applyOttoCritSpend(d);
        unblock=true;
      }
      return this._finishAfterCritChoice(d,skip,unblock,card,delay);
    }
    _finishAfterCritChoice(d,skip,unblock,card,delay){
      if(this.s.is1v2){
        const attack=this.s.pendingAttack;
        if(attack && d>6 && this.ottoCoverFor(this.s[this.s.attackTarget||'ai'])){
          attack.ottoCoveredDamage=d-6;
          d=6;
        }
        if(d&&!skip&&!unblock){
          this.s.phase='AI_DEFEND';this.s.busy=true;
          if((Number(delay)||0)>0)this.later(()=>this.runAIDefend1v2(card,d),delay);
          else return this.runAIDefend1v2(card,d)
        }
        else{this.s.phase='AI_DEFEND';this.s.busy=true;this.deferSettlement('PLAYER_ATTACK',d,0)}
        return this.check();
      }
      if(d&&!skip&&!unblock){this.s.phase='AI_DEFEND';this.s.busy=true;this.later(()=>this.aiDefend(card,d),delay)}
      else{this.s.phase='AI_DEFEND';this.s.busy=true;this.deferSettlement('PLAYER_ATTACK',d,0)}
      return this.check();
    }
    resolveAttackModChoice(params={}){
      if(this.s.phase!=='ATTACK_MOD_CHOICE'||!this.s.pendingAttackMod)throw Error('当前没有待处理的攻击修正');
      if(this.s.pendingAttack&&this.s.pendingAttack.attackModifier&&(params.bonus||params.unblock||params.evilRoulette||params.recycle))throw Error('使用攻击修正Buff后不能再使用攻击修正道具');
      this.s.attackModBonus=params.bonus||0;
      if(params.recycle){
        const source=this.s.pendingAttackMod&&this.s.pendingAttackMod.card||this.s.atkCard;
        if(!source||source.borrowedMonster||source.isItemCard)throw Error('无法收回该进攻牌');
        if(this.s.isAdventure&&typeof this._pile==='function'){
          const pile=this._pile('player');
          const matches=c=>c&&(source.uid&&c.uid?source.uid===c.uid:
            typeof this._sameCard==='function'?this._sameCard(c,source):
            c.value===source.value&&c.color===source.color&&!c.isItemCard);
          if(!pile||![pile.discard,pile.deck,pile.hand].some(list=>Array.isArray(list)&&list.some(matches)))
            throw Error('进攻牌已不在玩家牌库中，无法使用垃圾回收');
        }
        if(this.s.pendingAttack){
          this.s.pendingAttack.recycleAttackCard=cp(source);
          this.s.pendingAttack.discardTopBeforeAttack=this.s.discardTopBeforePlayerAttack!==undefined&&this.s.discardTopBeforePlayerAttack?cp(this.s.discardTopBeforePlayerAttack):null;
          this.s.pendingAttack.discardTopBeforeAttackOwner=this.s.discardTopOwnerBeforePlayerAttack||null;
        }
        this.emit('desc','垃圾回收：将在技能结算后收回打出的进攻牌');
      }
      if(params.evilRoulette){
        const roll=this.rollD12('邪恶赌盘判定',{who:'player'});
        let d=Math.max(0,Number(this.s.pendingAttack&&this.s.pendingAttack.damage)||0);
        if(roll<=8){
          d=d*2;
          if(this.s.pendingAttack)this.s.pendingAttack.damage=d;
          if(this.s.pendingAttack)this.s.pendingAttack.damageMultiplier=2;
          this.emit('desc','邪恶赌盘：'+roll+'（1-8），伤害翻倍至'+d+'点');
        }else{
          if(this.s.pendingAttack)this.s.pendingAttack.damage=0;
          if(this.s.pendingAttack)this.s.pendingAttack.damageMultiplier=0;
          this.s.pendingAttackMod.skip=true;
          this.s.defenseSkipped=true;
          this.emit('desc','邪恶赌盘：'+roll+'（9-12），伤害降为0并跳过防御');
        }
      }
      if(params.unblock){
        this.s.pendingAttackMod.unblock=true;
        this.s.pendingAttackMod.skip=true;
        if(this.s.pendingAttack)this.s.pendingAttack.unblock=true;
        this.s.defenseSkipped=true;
      }
      return this.continueAfterAttackMod();
    }

    _status(){return window.FurryGame&&window.FurryGame.EngineStatus}
    _damage(){return window.FurryGame&&window.FurryGame.EngineDamage}
    _incomingDamageOptions(target,options={}){
      const inferAttack=options.allowPendingAttack===true||options.damageSource==null;
      const attack=options.pendingAttack||(inferAttack&&this.s&&this.s.pendingAttack),key=this._who(target);
      const owner=this.s&&this.s.atkOwner||(key==='player'?'ai':'player');
      const attackTarget=owner==='player'?(this.s.attackTarget||'ai'):'player';
      const matches=!!attack&&key===attackTarget;
      const isDrain=!!options.isDrain||(matches&&!!attack.isDrain);
      return Object.assign({},options,{isDrain,unblockable:!!(options.unblockable||options.unblock||options.type==='unblockable'||isDrain||(matches&&attack.unblock)),pendingAttack:options.pendingAttack||(matches?attack:null)});
    }
    _prepareHardenedHit(target,damage,options={}){const policy=this._damage();return policy&&policy.reduceUnblockable?policy.reduceUnblockable(this,target,damage,options):Math.max(0,Number(damage)||0)}
    heal(x,n,kind='heal'){const S=this._status();if(S&&S.heal){S.heal(this,x,n,kind);return}if(n<=0)return;let _before=x.hp;x.hp=Math.min(x.maxHp,x.hp+n);let _actual=x.hp-_before;if(this.name(x)==='Serenity'&&(_before<25||x.hp<25))x.bloodthirst=true;let w=x===this.s.player?'player':'ai';this.emit('heal',(kind==='wake'?'[苏醒]':kind==='drain'?'[吸血]':kind==='passive'?'[被动]':kind==='lush'?'[茂盛]':kind==='rest'?'[休憩]':'')+`❤️${_actual}`,null,{who:w,amount:_actual,kind});if(kind!=='drain'&&kind!=='wake'&&this.name(x)==='Serenity'&&!x.bloodthirst){x.hp=Math.min(x.maxHp,x.hp+1);this.emit('heal','[被动]❤️1',null,{who:w,amount:1,kind:'passive'})}}
    freeze(x,opts){const S=this._status();if(S&&S.freeze){S.freeze(this,x,opts);return}if(this.name(x)==='Serenity')return;const mod=this._getAdventureMod(this.name(x));if(mod&&mod.immuneFreeze)return;x.frozen=true;if(!opts||opts.silent!==true){let w=x===this.s.player?'player':'ai';this.emit('buff','[冷冻]',null,{who:w,kind:'freeze',stacks:1})}}
    blind(x,opts){const S=this._status();if(S&&S.blind){S.blind(this,x,opts);return}if(!x)return;x.blind=1;if(!opts||opts.silent!==true){let w=x===this.s.player?'player':(x===this.s.ai2?'ai2':'ai');this.emit('buff','[致盲]',null,{who:w,kind:'blind',stacks:1})}}
    iceSeal(x,opts){if(!x)return;const S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.add(x,'iceSeal',1);else x.iceSeal=Math.min(1,(x.iceSeal||0)+1);if(!opts||opts.silent!==true){let w=x===this.s.player?'player':(x===this.s.ai2?'ai2':'ai');this.emit('buff','[冰封]',null,{who:w,kind:'iceSeal',stacks:x.iceSeal})}}
    /** 施加[催眠]（阶段一标记）。沉睡状态免疫催眠；上限1层，重复施加无效。
     *  转化由 turnStart(w) 在持有者自己的进攻阶段结束时统一处理。 */
    applyHypnosis(x,opts){
      if(!x)return;
      if(x.sleep){this.emit('desc',this.name(x)+'处于[沉睡]，免疫[催眠]');return}
      if(x.hypnosis)return;
      const S=window.FurryGame&&window.FurryGame.StatusService;
      if(S)S.set(x,'hypnosis',true);else x.hypnosis=true;
      x.hypnosisArmed=false;
      if(!opts||opts.silent!==true){const w=this._who(x);this.emit('buff','[催眠]',null,{who:w,kind:'hypnosis',stacks:1})}
    }
    /** 持有催眠的角色完成自己的进攻阶段后立即转化为沉睡。 */
    _promoteHypnosis(ch,w){
      if(!ch||!ch.hypnosis||ch.sleep)return;
      const S=window.FurryGame&&window.FurryGame.StatusService;
      if(S)S.set(ch,'hypnosis',false);else ch.hypnosis=false;
      if(S)S.set(ch,'sleep',true);else ch.sleep=true;
      ch.hypnosisArmed=false;
      const label=w==='player'?'玩家':(ch.name||'AI');
      this.emit('buff','[催眠]→[沉睡]',null,{who:w,kind:'sleep',stacks:1});
      this.emit('desc',label+'的[催眠]转化为[沉睡]');
    }
    _drawNeedWithIceSeal(w,need){const ch=this.s[w];if(!ch||need<=0||(ch.iceSeal||0)<=0)return need;const S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.remove(ch,'iceSeal',1);else ch.iceSeal=Math.max(0,(ch.iceSeal||0)-1);const who=w==='player'?'player':(w==='ai2'?'ai2':'ai');this.emit('buff','-[冰封]',null,{who,kind:'iceSeal',stacks:ch.iceSeal});this.emit('desc',(who==='player'?'玩家':(ch.name||'AI'))+'因[冰封]少补1张牌');return Math.max(0,need-1)}
    burn(x,n,opts){const S=this._status();if(S&&S.burn){S.burn(this,x,n,opts);return}if(n>0){x.burn=Math.min(5,x.burn+n);if(!opts||opts.silent!==true){let w=x===this.s.player?'player':'ai';this.emit('buff',`+${n}[灼伤]`,null,{who:w,kind:'burn',stacks:x.burn})}}}
    bleed(x,n,opts){const S=this._status();if(S&&S.bleed){S.bleed(this,x,n,opts);return}if(n>0){x.bleed=Math.min(3,x.bleed+n);if(!opts||opts.silent!==true){let w=x===this.s.player?'player':'ai';this.emit('buff',`${n>1?n:''}[流血]`,null,{who:w,kind:'bleed',stacks:x.bleed})}}}
    _hasPurifyableBuff(ch){
      if(!ch)return false;
      const registry=window.FurryGame&&window.FurryGame.StatusRegistry;
      if(registry&&typeof registry.list==='function')return registry.list(ch).some(def=>def&&def.cleanse!=='never');
      return !!(ch.burn||ch.bleed||ch.frozen||ch.poison||ch.blind||ch.iceSeal||ch.bomb||ch.guard||ch.fly||ch.harden||ch.crit||ch.lush||ch.parasite||ch.diving||ch.scorch||(ch.hypothermia&&ch.hypothermia>0)||ch.hypnosis||ch.sleep||ch.thorns||ch.sandblind||ch.chaos_red||ch.chaos_yellow||ch.chaos_blue||ch.chaos_green)
    }
    addGuard(x,n,opts){const S=this._status();if(S&&S.addGuard)return S.addGuard(this,x,n,opts);if(!x||n<=0)return 0;let before=x.guard||0;x.guard=Math.min(5,before+n);let added=x.guard-before;if(added>0&&(!opts||opts.silent!==true)){this.emit('buff',`+${added}[守护]`,null,{who:this._who(x),kind:'guard',stacks:x.guard})}return added}
    settleBleed(target,stacks){const S=this._status();if(S&&S.settleBleed){S.settleBleed(this,target,stacks);return}if((target.bleed||0)<=0||stacks<=0)return;this.hurt(target,stacks,true,{silent:true});target.bleed--;let w=target===this.s.player?'player':(target===this.s.ai2?'ai2':'ai');this.emit('bleedSettle',`[流血]🗡️${stacks}，层数-1`,null,{who:w,amount:stacks})}
    settleBurn(ch){if(!ch||!ch.burn)return 0;const dmg=ch.burn;const hpBefore=ch.hp;const keep=!!ch.scorch;const S=window.FurryGame&&window.FurryGame.StatusService;if(!keep){if(S)S.remove(ch,'burn',1);else ch.burn--}const w=this._who(ch);if(this.name(ch)==='Leon'){this.emit('burnSettle',keep?'[灼伤]免疫（[炙热]不消退）':'[灼伤]免疫，层数-1',null,{who:w,amount:0,hpBefore,hpAfter:ch.hp,scorch:keep});return 0}this.emit('burnSettle',keep?`[灼伤]🗡️${dmg}（[炙热]不消退）`:`[灼伤]🗡️${dmg}，层数-1`,null,{who:w,amount:dmg,hpBefore,hpAfter:Math.max(0,hpBefore-dmg),scorch:keep});this.hurt(ch,dmg,false,{silent:true});return dmg}
    setScorch(entity,on,opts){if(!entity)return;const was=!!entity.scorch;const S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.set(entity,'scorch',!!on);else entity.scorch=!!on;if(!opts||opts.silent!==true){const w=this._who(entity);if(on&&!was)this.emit('buff','[炙热]',null,{who:w,kind:'scorch',stacks:1});else if(!on&&was)this.emit('buff','-[炙热]',null,{who:w,kind:'scorch',stacks:0})}}
    poison(x,n,opts){const S=this._status();if(S&&S.poison)return S.poison(this,x,n,opts);n=Math.max(0,Number(n)||0);if(!x||!n)return 0;const before=Number(x.poison)||0;x.poison=Math.min(2,before+n);const added=x.poison-before;if(added>0&&(!opts||opts.silent!==true))this.emit('buff',`+${added}[中毒]`,null,{who:this._who(x),kind:'poison',stacks:x.poison,amount:added});return added}
    thorns(x,n,opts){const S=this._status();if(S&&S.thorns){S.thorns(this,x,n,opts);return}if(!x||n<=0)return;const before=x.thorns||0;x.thorns=Math.min(1,before+n);const added=x.thorns-before;if(added>0&&(before<=0||x.thornsTriggersLeft==null))x.thornsTriggersLeft=2;if(added>0&&(!opts||opts.silent!==true))this.emit('buff',`+${added}[荆棘]`,null,{who:this._who(x),kind:'thorns',stacks:x.thorns})}
    getHandLimit(owner='player'){const adapter=this._adapter();if(adapter&&adapter.handLimit)return adapter.handLimit(this,owner);const base=owner==='player'?(this.s.handLimit||5):5;return window.StatusService?window.StatusService.handLimit(this.s[owner],base):base}
    magmaVein(x,n=1,opts){const service=window.StatusService;if(!x||n<=0||!service)return;const before=service.amount(x,'magmaVein');service.add(x,'magmaVein',n);if(service.amount(x,'magmaVein')>before&&(!opts||!opts.silent)){const who=this._who(x);this.emit('buff','+1[熔脉]',null,{who,target:who,kind:'magmaVein',stacks:service.amount(x,'magmaVein')})}}
    quicksand(x,n=1,opts){const service=window.StatusService;if(!x||n<=0||!service)return;const before=service.amount(x,'quicksand');service.add(x,'quicksand',n);if(service.amount(x,'quicksand')>before&&(!opts||!opts.silent)){const who=this._who(x);this.emit('buff','+1[流沙]',null,{who,target:who,kind:'quicksand',stacks:service.amount(x,'quicksand')})}}
    harden(x,n=1,opts){const S=this._status();if(S&&S.harden)return S.harden(this,x,n,opts);if(!x||n<=0)return 0;const before=x.harden||0;x.harden=Math.min(2,before+n);const added=x.harden-before;if(added>0&&(!opts||opts.silent!==true))this.emit('buff','+'+added+'[硬化]',null,{who:this._who(x),target:this._who(x),kind:'harden',stacks:x.harden});return added}
    sandblind(x,n,opts){const S=this._status();if(S&&S.sandblind){S.sandblind(this,x,n,opts);return}if(!x||n<=0)return;const before=x.sandblind||0;x.sandblind=Math.min(6,before+n);const added=x.sandblind-before;if(added>0&&(!opts||opts.silent!==true))this.emit('buff',`+${added}[沙盲]`,null,{who:this._who(x),kind:'sandblind',stacks:x.sandblind})}
    _applyAttackSkillThorns(x){const S=this._status();if(S&&S.applyAttackSkillThorns){S.applyAttackSkillThorns(this,x);return}if(!x||!x.alive||!(x.thorns>0))return;if(x.thornsTriggersLeft==null)x.thornsTriggersLeft=2;if(x.thornsTriggersLeft<=0)return;x.thornsTriggersLeft-=1;this.hurt(x,1,'thorns')}
    /** Attack-skill release hooks: thorns damage, then sandblind miss check. Returns true if skill misses. */
    _onAttackSkillRelease(x){
      this.s.attackBuffAtRelease={owner:this.s.atkOwner||this._who(x),magma:x&&x.magmaVein||0};
      this._applyAttackSkillThorns(x);
      const S=this._status();
      if(S&&S.resolveSandblindOnAttackSkill)return !!S.resolveSandblindOnAttackSkill(this,x);
      if(!x||!x.alive)return false;
      const stacks=Math.max(0,Number(x.sandblind)||0);
      if(stacks<=0)return false;
      const who=this._who(x);
      const threshold=Math.min(12,stacks*2);
      const roll=this.rollD12('沙盲判定',{who});
      const failed=roll<=threshold;
      const spent=Math.min(stacks,failed?2:1);
      x.sandblind=Math.max(0,stacks-spent);
      this.emit('buff','-'+spent+'[沙盲]',null,{who,kind:'sandblind',stacks:x.sandblind});
      this.emit('desc',(x.name||'')+(failed?`[沙盲]判定失败（${roll}≤${threshold}），技能落空，跳过防御`:`[沙盲]判定通过（${roll}>${threshold}）`));
      return failed;
    }
    _finishAISandblindMiss(ownerKey){
      const key=ownerKey==='ai2'?'ai2':'ai';
      this.s.pendingAttack={damage:0,unblock:false};
      this._restoreAttackBuffs();
      this.s.phase=key==='ai2'?'AI2_TURN':'AI_TURN';
      this.s.busy=true;
      this.s.pendingAIContinue={afterEventId:this.ver};
      return this.check();
    }
    parasite(x,n,opts){const S=this._status();if(S&&S.parasite){S.parasite(this,x,n,opts);return}if(!x||n<=0)return;const before=x.parasite||0;x.parasite=Math.min(1,before+n);const added=x.parasite-before;if(added>0&&(!opts||opts.silent!==true)){this.emit('buff',`+${added}[寄生]`,null,{who:this._who(x),target:this._who(x),kind:'parasite',stacks:x.parasite})}}
    /**
     * Saiki 被动：⚔️阶段打出有效🟡牌（含指定为黄色的白/黑牌），对对手施加1层[流血]。
     * 流血在对手防御结算之后施加，避免对手防御技能立刻受到1独立伤害。
     * 直接持有 target 实体引用，避免 online 模式 swapParticipants 之后失效。
     */
    applySaikiPassive(attacker,target,card){
      if(this.name(attacker)!=='Saiki'||this.effective(card)!=='YELLOW')return;
      this.s.pendingSaikiBleed={target,stacks:1};
    }
    /**
     * 在攻防伤害结算之后执行：把 Saiki 被动延后的流血施加给记录的对手。
     */
    applyPendingSaikiBleed(){
      const pending=this.s&&this.s.pendingSaikiBleed;
      if(!pending)return;
      this.s.pendingSaikiBleed=null;
      if(!pending.target||!pending.target.alive)return;
      this.bleed(pending.target,pending.stacks||1);
    }
    /**
     * 在攻防伤害结算之后执行：把 Vixraps 6 牌延后的"对手灼伤结算+恢复"
     * 真正落实。effect() 阶段记录待处理目标，结算时读取实际灼伤伤害，
     * 避免被 _deferAttackBuffs 把灼伤层数的递减回滚回去。
     */
    applyPendingVixrapsBurnSettle(){
      const pending=this.s&&this.s.pendingVixrapsBurnSettle;
      if(!pending)return;
      this.s.pendingVixrapsBurnSettle=null;
      if(!pending.target||!pending.target.alive)return;
      const layer=pending.layer||0;
      if(layer<=0)return;
      // Heal from actual burn damage; some characters can ignore burn.
      // Route this through the normal heal API so the floating text is the
      // same ordinary recovery text used by every other healing effect.
      const damage=typeof this.settleBurn==='function'?(this.settleBurn(pending.target)||0):0;
      if(pending.attacker&&pending.attacker.alive&&damage>0){
        this.heal(pending.attacker, damage);
      }
      if(typeof this.emit==='function')this.emit('desc',`Vixraps 6牌：对手灼伤结算${damage}点，恢复${damage}点生命`);
    }
    /** 冻洋蓝鲸专属：潜水（正面buff，仅免疫蓝色攻击伤害，不阻止状态施加）。 */
    divingBlocksDamage(entity,atkCard){if(!entity||!entity.diving)return false;const card=atkCard||this.s.atkCard||this.s.discardTop;if(!card)return false;const blocked=this.effective(card)==='BLUE';if(blocked)this._emitBuffTrigger(entity,'diving',`${this.name(entity)}的[潜水]触发：免疫蓝色攻击`,card);return blocked}
    /** 冻洋蓝鲸专属：施加或移除潜水 buff。 */
    setDiving(entity,on,opts){if(!entity)return;const was=!!entity.diving;const S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.set(entity,'diving',!!on);else entity.diving=!!on;if(!opts||opts.silent!==true){const w=this._who(entity);const label=this.name(entity);if(on&&!was)this.emit('buff','[潜水]',null,{who:w,kind:'diving',stacks:1});else if(!on&&was)this.emit('buff','-[潜水]',null,{who:w,kind:'diving',stacks:0})}}
    /** 施加失温。失温达到2层时强制弃1张牌。 */
    _notifyHypothermiaDiscard(owner) {
      for (const opponent of owner === 'player' ? ['ai', 'ai2'] : ['player']) {
        const entity = this.s[opponent];
        if (!entity || !entity.alive) continue;
        CharacterRegistry.get(this.name(entity))?.onOpponentHypothermiaDiscard?.(this, opponent);
      }
    }

    hypothermia(target, amount, opts) {
      if (!target || amount <= 0 || this._getAdventureMod(this.name(target))?.immuneHypothermia) return;
      const before = target.hypothermia || 0;
      const status = Combat.StatusService;
      if (status) status.add(target, 'hypothermia', amount);
      else target.hypothermia = Math.min(2, before + amount);
      const owner = this._who(target);
      const silent = opts?.silent === true;
      if (!silent) this.emit('buff', `+${amount}[失温]`, null, { who: owner, kind: 'hypothermia', stacks: target.hypothermia });
      if (target.hypothermia < 2 || before >= 2) return;
      if (target === this.s.player) {
        this._queuePlayerHypothermiaDiscard();
      } else if (this.h[owner].length) {
        const hand = this.h[owner];
        const index = this.chooseAIDiscard(hand);
        const card = hand.splice(index, 1)[0];
        this.discardWithEvent(card, owner, { handIndex: index, desc: `${this.name(target)}[失温]2层，自动弃牌：${this.cardText(card)}` });
        this._notifyHypothermiaDiscard(owner);
      }
      if (status) status.remove(target, 'hypothermia', 1);
      else target.hypothermia = 1;
      if (!silent) this.emit('buff', '-[1层失温]', null, { who: owner, kind: 'hypothermia', stacks: target.hypothermia });
    }
    clearDebuffs(x){const S=this._status();if(S&&S.clearDebuffs){S.clearDebuffs(x,this);return}x.burn=0;x.bleed=0;x.poison=0;x.frozen=false;x.bomb=0;x.blind=0;x.iceSeal=0;x.hypothermia=0;x.hypnosis=false;x.hypnosisArmed=false;x.sleep=false;x.thorns=0;x.thornsTriggersLeft=0;x.sandblind=0;x.scorch=false}
    rememberAttackDebuffs(owner){let old=this.s.attackDebuffSnapshot;if(old&&old.owner===owner)return;let x=this.s[owner];this.s.attackDebuffSnapshot={owner,burn:x.burn,bleed:x.bleed,poison:x.poison||0,frozen:x.frozen,blind:x.blind||0,iceSeal:x.iceSeal||0,sandblind:x.sandblind||0,thorns:x.thorns||0,quicksand:x.quicksand||0}}
    cancelAttackDebuffs(owner,reflect=false){let snap=this.s.attackDebuffSnapshot;if(!snap||snap.owner!==owner)return;let x=this.s[owner],attackerKey=owner==='player'?(this.s.is1v2&&this.s.atkOwner&&this.s.atkOwner!=='player'?this.s.atkOwner:'ai'):'player',attacker=this.s[attackerKey],burn=Math.max(0,x.burn-snap.burn),bleed=Math.max(0,x.bleed-snap.bleed),poison=Math.max(0,(x.poison||0)-(snap.poison||0)),froze=!snap.frozen&&x.frozen,blinded=!(snap.blind||0)&&!!(x.blind||0),sealed=((x.iceSeal||0)>(snap.iceSeal||0)),sandblindAmt=Math.max(0,(x.sandblind||0)-(snap.sandblind||0)),thornsAmt=Math.max(0,(x.thorns||0)-(snap.thorns||0)),quicksandAmt=Math.max(0,(x.quicksand||0)-(snap.quicksand||0));let pending=this.s.pendingBuffRestore;if(pending&&pending.target===owner){bleed+=Math.max(0,pending.after.bleed-pending.before.bleed);burn+=Math.max(0,pending.after.burn-pending.before.burn);poison+=Math.max(0,pending.after.poison-pending.before.poison);if(pending.after.frozen&&!pending.before.frozen)froze=true;if(pending.after.blind&&!pending.before.blind)blinded=true;if((pending.after.iceSeal||0)>(pending.before.iceSeal||0))sealed=true;sandblindAmt+=Math.max(0,(pending.after.sandblind||0)-(pending.before.sandblind||0));thornsAmt+=Math.max(0,(pending.after.thorns||0)-(pending.before.thorns||0));quicksandAmt+=Math.max(0,(pending.after.quicksand||0)-(pending.before.quicksand||0));this.s.pendingBuffRestore=null}x.burn=snap.burn;x.bleed=snap.bleed;x.poison=snap.poison||0;x.frozen=snap.frozen;x.blind=snap.blind||0;x.iceSeal=snap.iceSeal||0;x.sandblind=snap.sandblind||0;x.thorns=snap.thorns||0;x.quicksand=snap.quicksand||0;if(reflect){this.burn(attacker,burn);this.bleed(attacker,bleed);this.poison(attacker,poison);if(froze)this.freeze(attacker);if(blinded)this.blind(attacker);if(sealed)this.iceSeal(attacker);if(sandblindAmt>0)this.sandblind(attacker,sandblindAmt);if(thornsAmt>0)this.thorns(attacker,Math.min(1,thornsAmt));if(quicksandAmt>0)this.quicksand(attacker,Math.min(1,quicksandAmt))}}
    hurt(x,n,kind=false,opts={}){const S=this._status();if(S&&S.hurt){S.hurt(this,x,n,kind,opts);return}n=Math.max(0,Number(n)||0);x.hp=Math.max(0,x.hp-n);x.alive=x.hp>0;if(this.name(x)==='Serenity'&&x.hp<25)x.bloodthirst=true;if(n>0&&!opts.silent){let w=x===this.s.player?'player':(x===this.s.ai2?'ai2':'ai');let tag=kind==='drain'?'吸血':kind==='bleed'||kind===true?'流血':kind==='poison'?'中毒':kind==='thorns'?'荆棘':'伤害';this.emit('hurt',kind&&kind!==false?`[${tag}]🗡️${n}`:`🗡️${n}`,null,{who:w,amount:n,bleed:kind==='bleed'||kind===true,drain:kind==='drain',poison:kind==='poison',thorns:kind==='thorns',suppressFloat:!!opts.suppressFloat})}}
    drainAttack(attacker,target,amount,opts={}){const S=this._status();if(S&&S.drainAttack)return S.drainAttack(this,attacker,target,amount,opts);let remaining=Math.max(0,Number(amount)||0);if(remaining<=0||!attacker||!target)return 0;if(opts.allowAvoidance!==false)remaining=this.applyDefenderAvoidance(target,remaining);const before=target.hp;this.hurt(target,remaining,'drain',opts);const taken=Math.max(0,before-target.hp);if(taken>0)this.heal(attacker,taken,'drain');return taken}
    dealAttackHit(attacker,target,amount,isDrain=false,opts={}){const incoming=this._incomingDamageOptions(target,Object.assign({},opts,{isDrain:!!isDrain||!!opts.isDrain}));let prepared=this._prepareHardenedHit(target,amount,incoming);const policy=this._damage();const capMod=CharacterRegistry.get(this.name(target));const cap=capMod&&capMod.incomingSkillDamageCap;if(cap!=null&&prepared>cap&&policy&&!policy.isBuffDamage(incoming)&&incoming.damageSource!=='counter'&&incoming.damageSource!=='buff'){this.emit('desc',(target.name||'目标')+'被动：技能伤害截断为'+cap+'点');prepared=cap}const hitOpts=Object.assign({},incoming,{hardenHandled:true});if(isDrain)return this.drainAttack(attacker,target,prepared,Object.assign({forceDrainAvoidance:true},hitOpts));this.hurt(target,prepared,false,hitOpts);return prepared}
    applyIncomingDamage(attacker,target,damage,opts={}){
      const isDrain=!!opts.isDrain;let dmg=Math.max(0,Number(damage)||0);
      if(!attacker||!target)return 0;
      const card=opts.atkCard||(this.s&&this.s.atkCard);
      const policy=this._damage(),isBuff=policy&&policy.isBuffDamage(opts);
      const canAvoid=policy?policy.canAvoid(opts):opts.allowAvoidance!==false;
      if(!opts.direct&&!isBuff&&this.divingBlocksDamage&&this.divingBlocksDamage(target,card)){
        this.emit('desc',(target.name||'')+'有[潜水]，免疫蓝色攻击伤害');dmg=0;
      }else if(isDrain){
        return this.dealAttackHit(attacker,target,dmg,true,opts);
      }else if(canAvoid){
        dmg=this.applyDefenderAvoidance(target,dmg,{forceSpend:true});
      }
      return this.dealAttackHit(attacker,target,dmg,false,opts);
    }
    /** 统一攻击接口：支持 normal/unblockable/drain/aoe 四种攻击类型。不可防御只跳过防御牌，飞翔/守护仍生效。 */
    performAttack(cfg={}){
      const{attacker:ak='player',target:tk='ai',damage=0,type='normal',aoeTargets=null,aoeDamage=0,skipTarget=true,allowAvoidance,silent=false,direct=false,suppressFloat=false,hypothermiaTarget=null,hypothermiaAmount=0,atkCard=null}=cfg;
      const attacker=this.s[ak],target=this.s[tk];
      if(!attacker||((type!=='aoe')&&(!target||!target.alive)))return 0;
      let total=0;
      const card=atkCard||this.s.atkCard;
      const policy=this._damage(),isBuff=policy&&policy.isBuffDamage(cfg);
      const canAvoid=policy?policy.canAvoid(cfg):allowAvoidance!==false;
      const avoidOpts={forceSpend:true};
      const hitOpts={silent,suppressFloat,damageSource:isBuff?'buff':(cfg.damageSource||'attack'),hardenHandled:true};
      if(type==='aoe'){
        if(aoeTargets&&aoeDamage>0){
          for(const vk of aoeTargets){
            if(skipTarget&&vk===tk)continue;
            const vc=this.s[vk];
            if(!vc||!vc.alive)continue;
            if(!direct&&!isBuff&&this.divingBlocksDamage(vc,card))continue;
            let admg=Math.max(0,Number(aoeDamage)||0);
            const incoming=this._incomingDamageOptions(vc,cfg);
            admg=this._prepareHardenedHit(vc,admg,incoming);
            const otto=!isBuff&&admg>6&&this.ottoCoverFor(vc);
            if(otto){
              this.settleOttoCover(otto,admg-6);
              admg=6;
            }
            if(canAvoid)admg=this.applyDefenderAvoidance(vc,admg,Object.assign({},incoming,avoidOpts,{hardenHandled:true}));
            if(admg<=0)continue;
            this.hurt(vc,admg,false,direct?hitOpts:{silent:true});
            if(!direct)this.emit('hurt','受到'+admg+'点伤害',null,{who:vk,target:vk,amount:admg});
            total+=admg;
          }
        }
      }else{
        let dmg=Math.max(0,Number(damage)||0);
        if(!direct&&!isBuff&&this.divingBlocksDamage(target,card)){this.emit('desc',target.name+'有[潜水]，免疫蓝色攻击伤害');dmg=0}
        else {const incoming=this._incomingDamageOptions(target,cfg);dmg=this._prepareHardenedHit(target,dmg,incoming);if(canAvoid)dmg=this.applyDefenderAvoidance(target,dmg,Object.assign({},incoming,avoidOpts,{hardenHandled:true}))}
        if(type==='drain'){
          const before=target.hp;this.hurt(target,dmg,'drain',hitOpts);
          const taken=Math.max(0,before-target.hp);
          if(taken>0&&attacker)this.heal(attacker,taken,'drain');
          total=taken;
        }else{this.hurt(target,dmg,false,hitOpts);total=dmg}
      }
      if(cfg.commitAttackEffects && typeof this.commitAttackStatuses==='function')this.commitAttackStatuses('afterDamage');
      if(hypothermiaTarget&&hypothermiaAmount>0){
        const th=this.s[hypothermiaTarget];
        if(th&&th.alive){
          if(typeof this.hypothermia==='function')this.hypothermia(th,hypothermiaAmount);
          else th.hypothermia=Math.min(2,(th.hypothermia||0)+hypothermiaAmount);
        }
      }
      return total;
    }
    _enemyKeys(attacker){if(attacker==='player')return['ai','ai2'].filter(k=>this.s[k]&&this.s[k].alive);return['player'].filter(k=>this.s[k]&&this.s[k].alive)}
    _allKeysExcept(self){return['player','ai','ai2'].filter(k=>k!==self&&this.s[k]&&this.s[k].alive)}
    performAoeEnemies(attacker='player',damage=0,opts={}){const targets=this._enemyKeys(attacker);if(!targets.length)return 0;return this.performAttack({type:'aoe',attacker,target:targets[0],aoeTargets:targets,aoeDamage:damage,skipTarget:false,...opts})}
    performAoeAllExceptSelf(attacker='player',damage=0,opts={}){const targets=this._allKeysExcept(attacker);if(!targets.length)return 0;return this.performAttack({type:'aoe',attacker,target:targets[0],aoeTargets:targets,aoeDamage:damage,skipTarget:false,...opts})}
    chooseMozeGuardUse(guard,damage,hp){if(damage>=hp)return Math.min(guard,damage);if(damage<=2)return 0;if(guard>=3&&damage>=5)return Math.min(guard,damage);if(guard>=2&&damage>=4)return Math.min(guard,damage);if(hp<=30)return Math.min(guard,damage);return 0}
    chooseDefenderGuardUse(defender,damage){let guard=defender.guard||0;if(damage<=0||guard<=0)return 0;if(this.s.isAdventure)return Math.min(guard,damage);return this.chooseMozeGuardUse(guard,damage,defender.hp)}
    teammateOf(entity) {
      if (!this.s.is1v2 || this.s.isAdventure || !entity) return null;
      const teammate = entity === this.s.ai ? this.s.ai2 : entity === this.s.ai2 ? this.s.ai : null;
      return teammate && teammate.alive ? teammate : null;
    }

    ottoCoverFor(defender) {
      const teammate = this.teammateOf(defender);
      return teammate && this.name(defender) === 'Serenity' && this.name(teammate) === 'Otto'
        ? teammate : null;
    }

    settleOttoCover(otto, excess) {
      const damage = Math.floor(excess / 2);
      this.emit('desc', 'Otto 承担队友超出的' + excess + '点伤害，格挡' + (excess - damage) + '点');
      if (damage > 0) this.hurt(otto, damage);
    }

    applyDefenderGuard(defender,damage,opts={}){
      if(!defender||damage<=0)return Math.max(0,damage);
      const use=opts.forceSpend?Math.min(defender.guard||0,damage):this.chooseDefenderGuardUse(defender,damage);
      const service=Combat.StatusService;
      let remaining=Math.max(0,damage-use);
      if(use>0){
        if(service)service.remove(defender,'guard',use);else defender.guard-=use;
        this.emit('desc',defender.name+'消耗'+use+'层[守护]，减免'+use+'点伤害');
      }
      const teammate=this.teammateOf(defender);
      if(teammate&&this.name(teammate)==='Moze'&&remaining>0){
        const available=Math.min(2,teammate.guard||0);
        const support=opts.forceSpend?Math.min(available,remaining):this.chooseMozeGuardUse(available,remaining,defender.hp);
        if(support>0){
          if(service)service.remove(teammate,'guard',support);else teammate.guard-=support;
          this.emit('desc',teammate.name+'为'+defender.name+'消耗'+support+'层[守护]');
          remaining-=support;
        }
      }
      return remaining;
    }
    applyDefenderFly(defender,damage){if(!defender||damage<=0)return Math.max(0,damage);let stacks=Math.max(0,Number(defender.fly)||0);if(stacks<=0)return Math.max(0,damage);let S=window.FurryGame&&window.FurryGame.StatusService;while(stacks>0&&damage>0){if(S)S.remove(defender,'fly',1);else defender.fly=stacks-1;stacks=Math.max(0,Number(defender.fly)||0);this.emit('desc',defender.name+'消耗1层[飞翔]尝试躲避');const roll=this.rollD12('飞翔判定',{who:this._who(defender)});if(roll<=6){this.emit('desc',defender.name+'飞翔躲避成功（'+roll+'，1-6成功）');return 0}this.emit('desc',defender.name+'飞翔躲避失败（'+roll+'，7-12失败）')}return Math.max(0,damage)}
    applyDefenderAvoidance(defender,damage,opts={}){const incoming=this._incomingDamageOptions(defender,opts);const policy=this._damage();if(policy&&!policy.canAvoid(incoming))return Math.max(0,damage);let remaining=this._prepareHardenedHit(defender,damage,incoming);let avoidOpts=Object.assign({},incoming,{hardenHandled:true});remaining=this.applyDefenderFly(defender,remaining);if(remaining>0)remaining=this.applyDefenderGuard(defender,remaining,avoidOpts);return remaining}
    counterAttack(attacker,target,damage,opts={}){const attackerKey=typeof attacker==='string'?attacker:this._who(attacker),targetKey=typeof target==='string'?target:this._who(target);if(!attackerKey||!targetKey||!damage)return 0;return this.performAttack(Object.assign({type:'normal',attacker:attackerKey,target:targetKey,damage:Number(damage)||0,damageSource:'counter',allowAvoidance:true,direct:true},opts))}
    _shouldDeferGameOver(){return!!(this.pendingSettlement||this.s&&this.s.phase==='GUARD_CHOICE'||this.s&&this.s.queuedCounterHits&&this.s.queuedCounterHits.length)}
    applyDrainAvoidance(defender,damage){
      let remaining=this.applyDefenderFly(defender,damage);
      if(remaining>0&&defender&&(defender.guard||0)>0){
        const use=Math.min(defender.guard,remaining);
        defender.guard-=use;remaining-=use;
        this.emit('desc',defender.name+'消耗'+use+'层[守护]，减免'+use+'点吸血伤害');
      }
      return Math.max(0,remaining);
    }
    playerNeedsAvoidChoice(){return (this.s.player.guard||0)>0||(this.s.player.fly||0)>0}
    askGuard(d,bleed=0){this.s.pendingGuardDamage=Math.max(0,d);this.s.pendingGuardBleed=bleed;this.s.pendingDefenseDamage=Math.max(0,d);if(d<=0||!this.playerNeedsAvoidChoice())return this._settleAvoidedAttack(d);this.s.pendingDialog='guard';this.s.phase='GUARD_CHOICE';this.s.busy=false}
    _pendingBleedActive(){let defCard=this.s.defCard;return defCard&&defCard.isNumberCard&&defCard.value<=2?(this.s.pendingGuardBleed??0):0}
    _settleAvoidedAttack(remaining){const defenseBleed=this._pendingBleedActive();this.s.pendingDialog=null;this.s.pendingGuardDamage=0;this.s.pendingGuardBleed=0;this.s.phase='AI_TURN';this.deferSettlement('AI_ATTACK',Math.max(0,remaining),defenseBleed);return this.check()}
    chooseFly(){let incoming=this.s.pendingGuardDamage||0,p=this.s.player;if((p.fly||0)<=0)return this._settleAvoidedAttack(incoming);p.fly--;this.emit('desc','消耗1层[飞翔]尝试躲避');const roll=this.rollD12('飞翔判定',{who:'player'});if(roll<=6){this.emit('desc','飞翔躲避成功（'+roll+'，1-6成功）');return this._settleAvoidedAttack(0)}this.emit('desc','飞翔躲避失败（'+roll+'，7-12失败）');if(!this.playerNeedsAvoidChoice())return this._settleAvoidedAttack(incoming);this.s.pendingDialog='flyRetry';this.s.phase='GUARD_CHOICE';this.s.busy=false;return this.state()}
    chooseFlyContinue(choice){const opts=choice&&typeof choice==='object'?choice:{again:!!choice};if(opts.again)return this.chooseFly();if(opts.skipGuard)return this.chooseGuard(0);this.askGuard(this.s.pendingGuardDamage||0,this.s.pendingGuardBleed||0);return this.state()}
    clearPositiveBuffs(x){const S=this._status();if(S&&S.clearPositiveBuffs){S.clearPositiveBuffs(x,this);return}if(!x)return;x.guard=0;x.fly=0;x.harden=0;x.crit=0;x.lush=0;x.parasite=0;x.diving=false;x.chaos_red=false;x.chaos_yellow=false;x.chaos_blue=false;x.chaos_green=false}
    _markBombPlay(owner){if(!this.s||!this.s[owner]||!(this.s[owner].bomb||0))return;this.s.bombPlayTokens=this.s.bombPlayTokens||{};this.s.bombPlayTokens[owner]=(this.s.bombPlayTokens[owner]||0)+1}
    _tickBomb(owner='ai'){const D=this._damage();if(D&&D.tickBomb){D.tickBomb(this,owner);return}let target=this.s&&this.s[owner],tokens=this.s&&this.s.bombPlayTokens;if(!target||!target.alive||(target.bomb||0)<=0||!tokens||!tokens[owner])return;if(--tokens[owner]<=0)delete tokens[owner];target.bomb--;const who=owner==='player'?'player':(owner==='ai2'?'ai2':'ai');if(target.bomb<=0){const bd=(window.StatusRegistry&&window.StatusRegistry.bombExplodeDamage())||10;this.hurt(target,bd,false,{silent:true});this.emit('bombExplode','[定时炸弹]🗡️'+bd,null,{who,amount:bd})}else{this.emit('buff','炸弹倒计时：'+target.bomb,null,{who,kind:'bomb',stacks:target.bomb})}}
    deferSettlement(kind,damage,bleed=0){const T=this._turnMachine();if(T&&T.deferSettlement){T.deferSettlement(this,kind,damage,bleed);return}damage=Math.max(0,Number(damage)||0);bleed=Math.max(0,Number(bleed)||0);this.s.pendingDefenseDamage=damage;this.s.busy=true;this.pendingSettlement={kind,damage,bleed,isDrain:!!(this.s.pendingAttack&&this.s.pendingAttack.isDrain),afterEventId:this.ver};if(!this.events.length)this.acknowledgeEvents(this.ver)}
    _deferAttackBuffs(targetKey,before){let target=this.s[targetKey];if(!target)return;let now={bleed:target.bleed||0,burn:target.burn||0,poison:target.poison||0,frozen:!!target.frozen,blind:target.blind||0,iceSeal:target.iceSeal||0,sandblind:target.sandblind||0,thorns:target.thorns||0,quicksand:target.quicksand||0};let changed=now.bleed!==(before.bleed||0)||now.burn!==(before.burn||0)||now.poison!==(before.poison||0)||now.frozen!==!!before.frozen||now.blind!==(before.blind||0)||now.iceSeal!==(before.iceSeal||0)||now.sandblind!==(before.sandblind||0)||now.thorns!==(before.thorns||0)||now.quicksand!==(before.quicksand||0);if(!changed)return;this.s.pendingBuffRestore={target:targetKey,after:now,before:{bleed:before.bleed||0,burn:before.burn||0,poison:before.poison||0,frozen:!!before.frozen,blind:before.blind||0,iceSeal:before.iceSeal||0,sandblind:before.sandblind||0,thorns:before.thorns||0,quicksand:before.quicksand||0}};target.bleed=before.bleed||0;target.burn=before.burn||0;target.poison=before.poison||0;target.frozen=!!before.frozen;target.blind=before.blind||0;target.iceSeal=before.iceSeal||0;target.sandblind=before.sandblind||0;target.thorns=before.thorns||0;target.quicksand=before.quicksand||0}
    _restoreAttackBuffs(){if(!this.s.pendingBuffRestore)return;let r=this.s.pendingBuffRestore,target=this.s[r.target];if(target){let w=r.target==='player'?'player':(r.target==='ai2'?'ai2':'ai'),add=r.after.bleed-r.before.bleed;if(add){target.bleed=Math.min(3,Math.max(0,(target.bleed||0)+add));this.emit('buff',`${add>0?(add>1?add:''):add}[流血]`,null,{who:w,kind:'bleed',stacks:target.bleed})}add=r.after.burn-r.before.burn;if(add){target.burn=Math.min(5,Math.max(0,(target.burn||0)+add));this.emit('buff',`${add>0?'+':''}${add}[灼伤]`,null,{who:w,kind:'burn',stacks:target.burn})}add=r.after.poison-r.before.poison;if(add){target.poison=Math.min(2,Math.max(0,(target.poison||0)+add));this.emit('buff',`${add>0?'+':''}${add}[中毒]`,null,{who:w,kind:'poison',stacks:target.poison})}if(r.after.frozen&&!r.before.frozen&&!target.frozen){target.frozen=true;this.emit('buff','[冷冻]',null,{who:w,kind:'freeze',stacks:1})}if((r.after.blind||0)>(r.before.blind||0)){target.blind=1;this.emit('buff','[致盲]',null,{who:w,kind:'blind',stacks:1})}if((r.after.iceSeal||0)>(r.before.iceSeal||0)){target.iceSeal=Math.min(1,r.after.iceSeal);this.emit('buff','[冰封]',null,{who:w,kind:'iceSeal',stacks:target.iceSeal})}add=r.after.sandblind-r.before.sandblind;if(add>0){target.sandblind=Math.min(6,(target.sandblind||0)+add);this.emit('buff',`+${add}[沙盲]`,null,{who:w,kind:'sandblind',stacks:target.sandblind})}add=r.after.thorns-r.before.thorns;if(add>0){const tb=target.thorns||0;target.thorns=Math.min(1,tb+add);if(tb<=0||target.thornsTriggersLeft==null)target.thornsTriggersLeft=2;this.emit('buff',`+${add}[荆棘]`,null,{who:w,kind:'thorns',stacks:target.thorns})}add=r.after.quicksand-r.before.quicksand;if(add>0){target.quicksand=Math.min(1,(target.quicksand||0)+add);this.emit('buff','+1[流沙]',null,{who:w,kind:'quicksand',stacks:target.quicksand})}}this.s.pendingBuffRestore=null}
  acknowledgeEvents(through){const T=this._turnMachine();if(T&&T.acknowledgeEvents){T.acknowledgeEvents(this,through);return}this.events=this.events.filter(e=>(e.id||0)>through);let bridge=this.s.pendingAIBridge;if(bridge&&through>=bridge.afterEventId){this.s.pendingAIBridge=null;this._tickBomb(bridge.owner||'ai');if(bridge.mode==='defense')this.later(()=>this.aiDefend(bridge.attackCard,bridge.damage),220);else later(()=>this.aiTurn(),220)}let continuation=this.s.pendingAIContinue;if(continuation&&through>=continuation.afterEventId){this.s.pendingAIContinue=null;this._tickBomb(this.s.atkOwner||'ai');this.continueAIAttack();return}let p=this.pendingSettlement;if(!p||through<p.afterEventId)return;this.pendingSettlement=null;this.s.pendingDefenseDamage=0;if(p.kind==='PLAYER_ATTACK'){let forceEnd=!!this.s.forceEndPlayerTurn;this.s.forceEndPlayerTurn=false;this._restoreAttackBuffs();let target=this.s.attackTarget||'ai',targetChar=this.s[target]||this.s.ai;let isDrain=!!(p.isDrain||(this.s.pendingAttack&&this.s.pendingAttack.isDrain));let dmg=p.damage;if(this.divingBlocksDamage(targetChar,this.s.atkCard)){this.emit('desc',targetChar.name+'有[潜水]，免疫蓝色攻击伤害');dmg=0;}else if(!isDrain)dmg=this.applyDefenderAvoidance(targetChar,dmg);this.dealAttackHit(this.s.player,targetChar,dmg,isDrain);this.settleBleed(targetChar,p.bleed);this.resolveSerenityHalf();this.applyPendingSaikiBleed();this.applyPendingVixrapsBurnSettle();        this._afterPlayerAttackSettled(forceEnd);this.check();return}let forceEnd=!!this.s.forceEndAITurn;this.s.forceEndAITurn=false;let bombOwner=this.s.atkOwner||'ai';this._restoreAttackBuffs();let isDrain=!!(p.isDrain||(this.s.pendingAttack&&this.s.pendingAttack.isDrain));let dmg=p.damage;if(this.divingBlocksDamage(this.s.player,this.s.atkCard)){this.emit('desc','你有[潜水]，免疫蓝色攻击伤害');dmg=0;}this.dealAttackHit(this.s[bombOwner]||this.s.ai,this.s.player,dmg,isDrain);this.settleBleed(this.s.player,p.bleed);this._tickBomb(bombOwner);this.resolveSerenityHalf();this.applyPendingSaikiBleed();this.applyPendingVixrapsBurnSettle();this._grantChaosIfKnight('ai');if(forceEnd)this.endAi();else this.continueAIAttack()}
    continueAIAttack(){const T=this._turnMachine();if(T&&T.continueAIAttack)return T.continueAIAttack(this);if(!this.s)return;if(!this.s.player.alive||!this.s.ai.alive){this.check();return}this.s.phase='AI_TURN';this.s.busy=true;this.s.pendingAttack=null;this.s.pendingDefenseDamage=0;this.s.attackDebuffSnapshot=null;this.s.atkCard=this.s.defCard=null;this.s.atkOwner=this.s.defOwner=null;this.s.revealCards=[];this.later(()=>this.aiTurn(),220);return this.check()}
    resolveSerenityHalf(){let key=this.s.serenityHalfTarget;if(!key)return;let x=this.s[key],before=x.hp;x.hp=Math.ceil(x.hp/2);x.alive=x.hp>0;this.s.serenityHalfTarget=null;this.emit('desc',`Serenity 0牌：攻防结束，${key==='player'?'玩家':'AI'}生命减半（-${before-x.hp}）`)}
    chooseGuard(stacks){let incoming=this.s.pendingGuardDamage||0,use=Math.max(0,Math.min(stacks||0,this.s.player.guard,incoming)),remaining=Math.max(0,incoming-use),bleed=this.s.pendingGuardBleed||0,defCard=this.s.defCard,bleedActive=defCard&&defCard.isNumberCard&&defCard.value<=2?bleed:0;let S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.remove(this.s.player,'guard',use);else this.s.player.guard-=use;this.s.pendingDialog=null;this.s.pendingGuardDamage=0;this.s.pendingGuardBleed=0;this.s.phase='AI_TURN';this.emit('desc',`消耗${use}层[守护]，减免${use}点[伤害]，剩余${remaining}点待结算`);this.deferSettlement('AI_ATTACK',remaining,bleedActive);return this.check()}
    clean(x,all=false,kind=null){const S=this._status();if(S&&S.clean){S.clean(x,all,kind);return}if(all){x.burn=0;x.bleed=0;x.poison=0;x.frozen=false;x.bomb=0;x.blind=0;x.iceSeal=0;x.hypothermia=0;x.hypnosis=false;x.hypnosisArmed=false;x.sleep=false;x.thorns=0;x.thornsTriggersLeft=0;x.sandblind=0;x.guard=0;x.fly=0;x.lush=0;x.crit=0;x.parasite=0;x.diving=false;x.scorch=false;x.chaos_red=false;x.chaos_yellow=false;x.chaos_blue=false;x.chaos_green=false}else if(kind==='burn'&&x.burn)x.burn--;else if(kind==='bleed'&&x.bleed)x.bleed--;else if(kind==='poison'&&x.poison)x.poison--;else if(kind==='thorns'){x.thorns=0;x.thornsTriggersLeft=0;}else if(kind==='sandblind'&&x.sandblind)x.sandblind--;else if(kind==='freeze')x.frozen=false;else if(kind==='bomb')x.bomb=0;else if(kind==='blind')x.blind=0;else if(kind==='iceSeal')x.iceSeal=0;else if(kind==='hypothermia'&&x.hypothermia)x.hypothermia=0;else if(kind==='bind'){}else if(kind==='guard'&&x.guard)x.guard--;else if(kind==='fly'&&x.fly)x.fly--;else if(kind==='lush'&&x.lush)x.lush--;else if(kind==='crit'&&x.crit)x.crit--;else if(kind==='parasite'&&x.parasite)x.parasite--;else if(kind==='diving')x.diving=false;else if(kind==='scorch')x.scorch=false;else if(kind==='bloodthirst'){}else if(x.burn)x.burn--;else if(x.bleed)x.bleed--;else if(x.poison)x.poison--;else if(x.bomb)x.bomb=0;else x.frozen=false}
    chooseSuperPurifyTarget(target){this.s.pendingDialog=null;let ch=this.s[target];if(!ch||!ch.alive)throw Error('目标已出局');this.clean(ch,true);let label=target==='player'?'玩家':(this.s.is1v2&&target==='ai2'?'AI2':'AI');this.emit('desc','超级净化：清除'+label+'所有可净化状态（印记保留）');this._flushPendingKnightChaos();this._resumeVixrapsPassiveAfterDialog();return this.state()}
    turnStart(w){let x=this.s[w];if(!x||!x.alive)return;
      // Cleansed sleep has no wake-up effect; only a still-active marker at turn start is consumed.
      if(x.sleep){const S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.clear(x,'sleep');else x.sleep=false;x.hypnosisArmed=false;this.heal(x,10,'wake')}
      // Promote hypnosis only for the attacker whose phase just ended.
      // Promoting every other participant breaks 1v2 (AI2 would sleep when AI1 starts).
      const ended=this.s.pendingHypnosisPromote;
      this.s.pendingHypnosisPromote=null;
      if(ended&&ended!==w){
        const ch=this.s[ended];
        if(ch&&ch.alive&&ch.hypnosis)this._promoteHypnosis(ch,ended);
      }
      // DesertHyena [嘲弄]: roll once when enemies enter defend (player attack phase);
      // clear when that enemy enters its own attack phase.
      if(this.s.isAdventure){
        if(w==='player')this._rollAdventureDefendPhaseMocks();
        else if(w==='ai'||w==='ai2')this._clearAdventureDefendPhaseMock(x);
      }
      // 荆棘：进入进攻回合时重置本回合剩余触发次数（有荆棘则为 2，否则 0）
      {const S=this._status();if(S&&S.resetThornsTriggersForAttackTurn)S.resetThornsTriggersForAttackTurn(x);else if((x.thorns||0)>0)x.thornsTriggersLeft=2;else x.thornsTriggersLeft=0;}
      if((x.poison||0)>0){let dmg=x.poison,who=w==='player'?'player':(w==='ai2'?'ai2':'ai');this.emit('poisonSettle',`[中毒]🗡️${dmg}`,null,{who,amount:dmg,hpBefore:x.hp,hpAfter:Math.max(0,x.hp-dmg)});this.hurt(x,dmg,'poison',{silent:true});if(this.name(x)==='Serenity'&&x.hp<25)x.bloodthirst=true}if((x.parasite||0)>0){let opp=null;if(w==='player'){opp=(this.s.ai&&this.s.ai.alive)?this.s.ai:((this.s.ai2&&this.s.ai2.alive)?this.s.ai2:null)}else opp=this.s.player;if(opp&&opp.alive)this.drainAttack(x,opp,1,{allowAvoidance:false,damageSource:'buff'})}if((x.lush||0)>0){const amt=Math.min(2,x.lush);this.heal(x,amt,'lush')}let n=this.name(x),m=CharacterRegistry.get(n);if(m)m.turnStart(this,x,w)}
    legal(c,def=false){
      if (def && c?.isNumberCard && c.value > 2) return false;
      return Card.matchesTop(c, this.s.discardTop);
    }
    select(i){
      const card=this.h.player[i];
      if(!card)throw Error('无效卡牌');
      if(this.s.phase==='SAIKI_SIX_JUDGE'||this.s.phase==='PLAYER_FIVE_CHOICE'){
        if(!card.isNumberCard)throw Error('该阶段只能选择数字牌');
        this.s.selectedCard=this.s.selectedCard===i?-1:i;
        return this.state();
      }
      if(this.s.phase==='PLAYER_DISCARD'){
        const pendingHand=this.s.pendingHandDiscard;
        if(pendingHand){
          const legal=this._computeLegalHand();
          if(Array.isArray(legal)&&legal[i]===false)throw Error(pendingHand.hint||'该牌不可选');
        }
        let a=this.s.selectedCards||[],p=a.indexOf(i);
        const redFlagDiscard=this.s.pendingRedFlagDiscard?.owner==='player';
        if(!redFlagDiscard&&(this.s.mayDiscardAfterSkill||this.s.pendingVixrapsPassive||this.s.pendingDiscardBeforeDefend||this.s.pendingHypothermiaDiscard||this.s.pendingKrakenDefendDiscard||this.s.pendingSerenitySixDiscard||pendingHand))a=p>=0?[]:[i];
        else if(p>=0)a.splice(p,1);
        else a.push(i);
        this.s.selectedCards=a;this.s.selectedCard=a.length?a[0]:-1;
      }else this.s.selectedCard=this.s.selectedCard===i?-1:i;
      return this.state();
    }
    itemKind(c){if(c.foresee)return'foresee';if(c.trophyWhite)return'trophyWhite';if(c.swapHand)return'swap';if(c.drawThree)return'drawThree';if(c.drawTwo)return'drawTwo';if(c.potion)return'potion';if(c.greenMagic||c.magicColor==='green')return'greenMagic';if(c.magic||c.magicColor==='purple')return'magic';if(c.superPurify)return'superPurify';if(c.purify)return'purify';if(c.shuffleToDeck)return'shuffle';return'wild'}
    _isAdventureBoss(x){if(!this.s.isAdventure||!window.AdventureRegistry)return false;return!!window.AdventureRegistry.getBoss(this.name(x))}
    itemEffectDesc(c,who){let actor=who==='player'?'玩家':who==='ai2'?'AI2':'AI',kind=this.itemKind(c);if(kind==='trophyWhite'){let def=window.AdventureRegistry&&c.trophyName?window.AdventureRegistry.getItem(c.trophyName):null;let effect=c.trophyEffect||def&&def.trophyEffect||'burn';if(effect==='bomb')return`${actor}打出定时炸弹：对手获得倒计时5的炸弹，并抽1张牌，然后继续搭桥`;if(effect==='roulette')return`${actor}打出俄罗斯赌盘：投掷12面骰，1-5伤害玩家，6-12伤害对手，并抽1张牌`;if(effect==='zero'){let label=this.s.phase==='PLAYER_DEFEND'?'释放角色防御0技能':'释放角色攻击0技能';return`${actor}打出${def&&def.displayName||'战利白卡'}：${label}`}if(effect==='drawTwo')return`${actor}打出${def&&def.displayName||'战利白卡'}：抽2张牌，然后继续搭桥`;if(effect==='greenMagic'||effect==='purpleMagic')return`${actor}打出${def&&def.displayName||'战利白卡'}：恢复3点生命，${effect==='greenMagic'?'清除自身可清除的负面状态':'清除当前对手可清除的正面状态'}，不抽牌，继续搭桥`;let label=effect==='drain'?'吸取对手至多'+Math.max(0,Number(def&&def.drainAmount)||3)+'点生命':effect==='bleed'?'施加1层流血':effect==='freeze'?'施加冷冻':effect==='iceSeal'?'施加[冰封]':effect==='hypothermia'?'施加1层[失温]':effect==='guard'?(this.s.phase==='PLAYER_DEFEND'?'格挡本次攻击至多5点伤害':'获得1层守护'):effect==='disarm'?'选择对手1张手牌弃掉':effect==='purify'?'清除自身或对手至多1个buff':effect==='fly'?'获得1层飞翔':effect==='crit'?'获得1层暴击':effect==='magmaVein'?'获得1层[熔脉]':effect==='diving'?'获得[潜水]':effect==='scorch'?'施加[炙热]':effect==='lush'?'获得1层茂盛':effect==='parasite'?'获得1层寄生':effect==='poison'?'施加1层中毒':effect==='thorns'?'施加1层荆棘':effect==='sandblind'?'施加2层沙盲':effect==='quicksand'?'施加1层[流沙]，手牌上限-1':effect==='riot'?'对手负面层数翻倍（不超上限），定时炸弹立即引爆':effect==='smallPotion'?'恢复'+Math.max(0,Number(def&&def.healAmount)||2)+'点生命':'施加1层灼伤';return`${actor}打出${def&&def.displayName||'战利白卡'}：${label}并抽1张牌，然后继续搭桥`}if(kind==='foresee')return`${actor}查看牌库顶5张牌，选择保留或弃置，然后继续搭桥`;if(kind==='swap')return`${actor}立即交换双方手牌，随后使用交换后的手牌继续搭桥`;if(kind==='drawThree')return`${actor}立即抽3张牌，然后继续搭桥`;if(kind==='drawTwo')return`${actor}立即抽2张牌，然后继续搭桥`;if(kind==='potion')return`${actor}立即恢复${this.s.isAdventure&&who!=='player'?3:5}点生命，然后继续搭桥`;if(kind==='magic'){let hp=who!=='player'&&this._isAdventureBoss(this.s[who==='ai2'?'ai2':'ai'])?5:3;return`${actor}打出紫魔法：恢复${hp}点生命，清除对手所有正面buff，然后继续搭桥`}if(kind==='greenMagic'){let hp=who!=='player'&&this._isAdventureBoss(this.s[who==='ai2'?'ai2':'ai'])?5:3;return`${actor}打出绿魔法：恢复${hp}点生命，清除自身所有负面状态，然后继续搭桥`}if(kind==='superPurify')return`${actor}选择目标，清除其全部可净化状态（印记保留），然后继续搭桥`;if(kind==='purify')return`${actor}立即净化1层debuff，然后继续搭桥`;if(kind==='shuffle')return`${actor}立即洗回弃牌库，然后继续搭桥`;return`${actor}指定颜色后继续搭桥`}
    blockPendingAttackDamage(amount) {
      const attack = this.s.pendingAttack;
      if (!attack) return 0;
      const preview = Math.max(0, Number(attack.damage) || 0);
      const block = Math.max(0, Number(amount) || 0);
      if (attack.damageBeforeFlatDefenseBlock == null) attack.damageBeforeFlatDefenseBlock = preview;
      attack.flatDefenseBlock = (attack.flatDefenseBlock || 0) + block;
      const blocked = Math.min(block, preview);
      attack.damage = preview - blocked;
      this.s.pendingDefenseDamage = attack.damage;
      return blocked;
    }
    useTrophyWhite(c, target, w='player'){
      if (!c || !c.trophyWhite) return false;
      // The caller resolves the target for the current card before entering
      // this method. Keep that object authoritative: falling back to the
      // state-wide attackTarget here can redirect a card to NPC1 when an old
      // snapshot still contains the default 1v2 target. Only use the state
      // target when a legacy caller omitted the target argument entirely.
      if (!target || !target.alive) {
        const selectedTargetKey = this.s && this.s.is1v2 &&
          (this.s.attackTarget === 'ai' || this.s.attackTarget === 'ai2') &&
          this.s[this.s.attackTarget] && this.s[this.s.attackTarget].alive
          ? this.s.attackTarget : null;
        target = selectedTargetKey
          ? this.s[selectedTargetKey]
          : (this.s.is1v2
            ? this.s[this.s.ai && this.s.ai.alive ? 'ai' : 'ai2']
            : this.s.ai);
      }
      let def=window.AdventureRegistry&&c.trophyName?window.AdventureRegistry.getItem(c.trophyName):null;
      let effect=c.trophyEffect||def&&def.trophyEffect||'burn';
      if (effect === 'zero') {
        let who=this.name(this.s.player);
        if (this.s.phase==='PLAYER_DEFEND') {
          let d=Math.max(0,Number(this.s.pendingAttack&&this.s.pendingAttack.damage)||0);
          let incomingCard=this.s.atkCard||this.s.discardTop,inheritedColor=this.effective(this.s.discardTop||incomingCard);
          let m=CharacterRegistry.get(who);
          if(m){let r=m.defend(this,who,0,d,c,this.s.player,target,'player',inheritedColor,{hurt:(x,n,b)=>this.hurt(x,n,b),heal:(x,n,k)=>this.heal(x,n,k),draw:(w2,n,an)=>this.draw(w2,n,an),burn:(x,n)=>this.burn(x,n),bleed:(x,n)=>this.bleed(x,n),poison:(x,n)=>this.poison(x,n),counter:(x,n)=>this.counterAttack(this.s.player,x,n),cancelAttackDebuffs:(o,r)=>this.cancelAttackDebuffs(o,r),clearDebuffs:x=>this.clearDebuffs(x),addGuard:(x,n)=>this.addGuard(x,n)});if(r){this.s.pendingAttack.damage=Math.max(0,r.remaining);this.s.pendingDefenseDamage=this.s.pendingAttack.damage;if(r.desc)this.emit('desc',r.desc)}}
        } else {
          if (this._onAttackSkillRelease(this.s.player)) {
            this.emit('desc', `${this.s.player.name} 0牌：技能落空，跳过防御`, c);
            this.gateAdventureAttackMod(c, 0, true, false);
            return true;
          }
          if(who==='Leon'&&this.s.isAdventure){
            if(this.s.is1v2)this.leonZero1v2(c);else this.beginLeonZeroDiscard(c);
            return true;
          }
          let r=this.effect(who,0,c,this.s.player,target);
          this.emit('desc',`${this.s.player.name} 0牌：${r.d}点伤害${(r.skip||r.unblock||r.d<=0)?'，跳过防御':''}`,c);
          this.gateAdventureAttackMod(c,r.d,r.skip,r.unblock,0,{
            isDrain:!!(r.isDrain||r.drain),
            aoeTargets:r.aoeTargets,
            aoeDamage:r.aoeDamage,
            hypothermiaTarget:r.hypothermiaTarget,
            hypothermiaAmount:r.hypothermiaAmount
          });
        }
        return true;
      }
      if (effect === 'bomb') {
        if (target) {
          target.bomb = 5;
          const targetKey = this._who(target);
          this.emit('buff', '炸弹倒计时：5', null, { who: targetKey, target: targetKey, kind: 'bomb', stacks: 5 });
        }
      } else if (effect === 'roulette') {
        const roll = this.rollD12('俄罗斯赌盘判定', { who: 'player' });
        if (roll <= 5) {
          this.hurt(this.s.player, 10);
          this.emit('desc', '俄罗斯赌盘：' + roll + '（1-5），玩家受到10点伤害');
        } else {
          this.hurt(target, 10);
          this.emit('desc', '俄罗斯赌盘：' + roll + '（6-12），对手受到10点伤害');
        }
      } else if (effect === 'guard') {
        if (this.s && this.s.phase === 'PLAYER_DEFEND' && this.s.pendingAttack) {
          const blocked = this.blockPendingAttackDamage(5);
          if (blocked) this.emit('desc', '守护战利白卡：格挡' + blocked + '点伤害');
        } else if (this.s && this.s.player) {
          this.addGuard(this.s.player, 1);
        }
      } else if (effect === 'fly') {
        this.s.player.fly = Math.min(2, (this.s.player.fly || 0) + 1);
        this.emit('buff', '+1[飞翔]', null, { who: 'player', target: 'player', kind: 'fly', stacks: this.s.player.fly });
      } else if (effect === 'magmaVein') {
        this.magmaVein(this.s[w]||this.s.player,1);
      } else if (effect === 'crit') {
        const status = window.FurryGame && window.FurryGame.StatusService;
        if (status) status.add(this.s.player, 'crit', 1);
        else this.s.player.crit = Math.min(3, (this.s.player.crit || 0) + 1);
        this.emit('buff', '+1[暴击]', null, { who: 'player', target: 'player', kind: 'crit', stacks: this.s.player.crit });
      } else if (effect === 'diving') {
        if (typeof this.setDiving === 'function') this.setDiving(this.s.player, true);
        else {
          this.s.player.diving = true;
          this.emit('buff', '[潜水]', null, { who: 'player', target: 'player', kind: 'diving', stacks: 1 });
        }
      } else if (effect === 'lush') {
        const status = window.FurryGame && window.FurryGame.StatusService;
        if (status) status.add(this.s.player, 'lush', 1);
        else this.s.player.lush = Math.min(2, (this.s.player.lush || 0) + 1);
        this.emit('buff', '+1[茂盛]', null, { who: 'player', target: 'player', kind: 'lush', stacks: this.s.player.lush });
      } else if (effect === 'parasite') {
        this.parasite(this.s.player, 1);
      } else if (effect === 'riot') {
        if (target) {
          const status = window.FurryGame && window.FurryGame.StatusService;
          const registry = (status && status.registry) || (window.FurryGame && window.FurryGame.StatusRegistry);
          const targetKey = this._who(target);
          const doubled = [];
          if (registry && registry.all) {
            registry.all.forEach(defStatus => {
              if (defStatus.polarity !== 'debuff' || defStatus.mark || defStatus.id === 'bomb') return;
              const amt = registry.amount(target, defStatus.id);
              if (amt <= 0) return;
              if (!defStatus.stack) return; // boolean at max 1 — nothing to double
              const next = Math.min(defStatus.max, amt * 2);
              if (next === amt) return;
              if (status && status.set) status.set(target, defStatus.id, next);
              else target[defStatus.property] = next;
              doubled.push(defStatus.label + next);
            });
          }
          const bombAmt = Math.max(0, Number(target.bomb) || 0);
          if (bombAmt > 0) {
            if (status && status.clear) status.clear(target, 'bomb', 'all');
            else target.bomb = 0;
            const bombDamage = (window.StatusRegistry && window.StatusRegistry.bombExplodeDamage)
              ? window.StatusRegistry.bombExplodeDamage()
              : 10;
            this.hurt(target, bombDamage, false, { silent: true });
            this.emit('bombExplode', '[定时炸弹]🗡️' + bombDamage, null, { who: targetKey, amount: bombDamage });
          }
          // 暴乱触发一次即时状态结算，不推进对手回合。
          if (target.alive && target.burn > 0) this.settleBurn(target);
          if (target.alive && target.bleed > 0) this.settleBleed(target, target.bleed);
          if (target.alive && target.poison > 0) {
            const amount = target.poison;
            const hpBefore = target.hp;
            this.hurt(target, amount, 'poison', { silent: true });
            this.emit('poisonSettle', '[中毒]🗡️' + amount, null, { who: targetKey, amount, hpBefore, hpAfter: target.hp });
          }
          const parts = [];
          if (doubled.length) parts.push('负面翻倍至' + doubled.join('、'));
          else parts.push('无可翻倍负面');
          if (bombAmt > 0) parts.push('炸弹引爆');
          this.emit('desc', '暴乱：' + parts.join('，'));
        }
      } else if (effect === 'drain') {
        this.performAttack({type:'drain',attacker:w,target:this._who(target),damage:Math.max(0,Number(def && def.drainAmount)||3),allowAvoidance:true,direct:true});
      } else if (effect === 'greenMagic' || effect === 'purpleMagic') {
        this.useItem(effect === 'greenMagic' ? { greenMagic: true } : { magic: true }, this.s[w] || this.s.player, target, w);
      } else if (effect === 'smallPotion') {
        const healAmt = Math.max(0, Number(def && def.healAmount) || 2);
        if (healAmt > 0) this.heal(this.s.player, healAmt);
      } else if (effect === 'purify') {
        const selfOk = this._hasPurifyableBuff(this.s.player);
        const oppOk = this._hasPurifyableBuff(target);
        if (!selfOk && !oppOk) {
          this.emit('desc', '净化之水：当前没有可净化的状态');
        } else {
          const targetKey = this._who(target);
          const resumePhase = this.s.phase === 'PLAYER_DEFEND' ? 'PLAYER_DEFEND' : 'PLAYER_PLAY';
          this.s.pendingTrophyPurify = {
            targetKey,
            count: Math.max(1, Number(def && def.purifyCount) || 1),
            resumePhase
          };
          this.s.pendingDialog = 'trophyPurify';
          this.s.phase = 'TROPHY_PURIFY_CHOICE';
          this.s.busy = false;
        }
      } else if (target && effect !== 'disarm') {
        if (effect === 'bleed') this.bleed(target, 1);
        else if (effect === 'freeze') this.freeze(target);
        else if (effect === 'iceSeal') this.iceSeal(target);
        else if (effect === 'hypothermia') this.hypothermia(target, 1);
        else if (effect === 'poison') this.poison(target, 1);
        else if (effect === 'thorns') this.thorns(target, 1);
        else if (effect === 'sandblind') this.sandblind(target, Math.max(1, Number(def && def.trophyStacks) || 2));
        else if (effect === 'quicksand') this.quicksand(target);
        else if (effect === 'scorch') {
          if (typeof this.setScorch === 'function') this.setScorch(target, true);
          else {
            const targetKey = this._who(target);
            target.scorch = true;
            this.emit('buff', '[炙热]', null, { who: targetKey, target: targetKey, kind: 'scorch', stacks: 1 });
          }
        }
        else this.burn(target, 1);
      }
      if (effect === 'disarm') {
        const targetKey = this._who(target);
        if (!this.h[targetKey] || !this.h[targetKey].length) {
          this.emit('desc', '缴械：对手没有手牌可弃');
        } else {
        const resumePhase = this.s.phase === 'PLAYER_DEFEND' ? 'PLAYER_DEFEND' : 'PLAYER_PLAY';
        this.s.pendingTrophyDisarm = { targetKey, resumePhase };
        this.s.pendingDialog = 'trophyDisarm';
        this.s.phase = 'TROPHY_DISARM_CHOICE';
        this.s.busy = false;
        }
      }
      if (w === 'player') {
        if (effect === 'drawTwo') this.draw('player', 2, true);
        else if (!def || def.drawCount !== 0) this.draw('player', 1, true);
      }
      return true;
    }
    chooseTrophyDisarm(targetKey, index) {
      if (!this.s || this.s.pendingDialog !== 'trophyDisarm') throw Error('当前没有待处理的缴械选择');
      const pending = this.s.pendingTrophyDisarm || {};
      const key = targetKey || pending.targetKey || 'ai';
      const hand = this.h[key];
      const target = this.s[key];
      const i = Number(index);
      if (!hand || !target || !target.alive || !Number.isInteger(i) || !hand[i]) throw Error('请选择有效的对手手牌');
      const card = hand.splice(i, 1)[0];
      this.discardWithEvent(card, key, { handIndex: i, desc: '缴械：对手弃掉' + this.cardText(card) });
      const resume = pending.resumePhase === 'PLAYER_DEFEND' ? 'PLAYER_DEFEND' : 'PLAYER_PLAY';
      this.s.pendingTrophyDisarm = null;
      this.s.pendingDialog = null;
      this.s.phase = resume;
      this.s.busy = false;
      if (resume === 'PLAYER_PLAY') this.s.attackTarget = null;
      this.emit('desc', (target.name || '对手') + '被缴械，弃掉1张手牌');
      this._tickBomb('player');
      return this.check();
    }
    chooseTrophyPurify(params = {}) {
      if (!this.s || this.s.pendingDialog !== 'trophyPurify') throw Error('当前没有待处理的净化之水选择');
      const pending = this.s.pendingTrophyPurify || {};
      const resume = pending.resumePhase === 'PLAYER_DEFEND' ? 'PLAYER_DEFEND' : 'PLAYER_PLAY';
      const finish = (message) => {
        this.s.pendingTrophyPurify = null;
        this.s.pendingDialog = null;
        this.s.phase = resume;
        this.s.busy = false;
        if (message)         this.emit('desc', message);
        this._flushPendingKnightChaos();
        this._tickBomb('player');
        return this.check();
      };
      const done = params && (params.done === true || (params.kind && typeof params.kind === 'object' && params.kind.done === true));
      if (done) return finish('净化之水：未移除状态');
      const rawList = Array.isArray(params)
        ? params
        : (Array.isArray(params.choices) ? params.choices : [params]);
      const count = Math.max(1, Number(pending.count) || 1);
      const oppKey = pending.targetKey || (this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai');
      const labels = {
        burn: '灼伤', freeze: '冷冻', bleed: '流血', poison: '中毒', thorns: '荆棘', sandblind: '沙盲', quicksand: '流沙',
        blind: '致盲', bomb: '炸弹', guard: '守护', fly: '飞翔', crit: '暴击',
        lush: '茂盛', parasite: '寄生', hypothermia: '失温', diving: '潜水', scorch: '炙热',
        hypnosis: '催眠', sleep: '沉睡', bloodthirst: '嗜血', bind: '捆缚',
        chaos_red: '混沌-红', chaos_yellow: '混沌-黄', chaos_blue: '混沌-蓝', chaos_green: '混沌-绿'
      };
      let removed = 0;
      const notes = [];
      for (const raw of rawList.slice(0, count)) {
        if (!raw) continue;
        const who = (typeof raw === 'object' && raw.who === 'opp') ? 'opp' : 'self';
        const kind = typeof raw === 'string' ? raw : raw.kind;
        if (typeof kind !== 'string' || !kind) continue;
        const target = who === 'opp' ? this.s[oppKey] : this.s.player;
        if (!target || !target.alive) continue;
        if (!this._hasPurifyableBuff(target)) continue;
        this.clean(target, false, kind);
        removed++;
        const side = who === 'opp' ? (target.name || '对手') : '自身';
        notes.push(side + '的' + (labels[kind] || kind));
      }
      if (!removed) throw Error('请选择要净化的状态，或点击完成');
      return finish('净化之水：清除' + notes.join('、'));
    }
    _beginVixrapsPassive(owner, card, continuationPhase) {
      if (!this.s || !card || !card.isBlack) return false;
      const ownerKey = owner === 'ai2' ? 'ai2' : owner === 'ai' ? 'ai' : 'player';
      const entity = this.s[ownerKey];
      if (!entity || this.name(entity) !== 'Vixraps') return false;
      this.s.pendingVixrapsPassive = {
        owner: ownerKey,
        phase: continuationPhase || (ownerKey === 'player' ? this.s.phase : 'AI_TURN'),
        card: cp(card),
        discarded: false
      };
      // Black purify/super-purify cards may open a dialog.  The passive must
      // happen after that effect resolves, immediately before the next bridge.
      if (this.s.pendingDialog) return false;
      return this._resolveVixrapsPassive();
    }

    _resolveVixrapsPassive() {
      const pending = this.s && this.s.pendingVixrapsPassive;
      if (!pending || (this.s.pendingDialog && pending.owner === 'player')) return false;
      const ownerKey = pending.owner === 'ai2' ? 'ai2' : pending.owner === 'ai' ? 'ai' : 'player';
      const entity = this.s[ownerKey];
      const hand = this.h[ownerKey] || [];
      if (!entity || this.name(entity) !== 'Vixraps') {
        this.s.pendingVixrapsPassive = null;
        return false;
      }
      if (ownerKey === 'player' && hand.length) {
        this.s.phase = 'PLAYER_DISCARD';
        this.s.busy = false;
        this.s.forcedDiscard = false;
        this.s.selectedCard = -1;
        this.s.selectedCards = [];
        this.emit('desc', 'Vixraps被动：请弃掉1张牌，然后恢复2点生命并施加1层灼伤');
        return true;
      }
      if (ownerKey !== 'player' && hand.length) {
        let index = this.chooseAIDiscard(hand);
        if (!Number.isInteger(index) || index < 0 || index >= hand.length) index = hand.length - 1;
        const discarded = hand.splice(index, 1)[0];
        if (discarded) {
          pending.discarded = true;
          this.discardWithEvent(discarded, ownerKey, {
            handIndex: index,
            desc: entity.name + '被动弃掉' + this.cardText(discarded)
          });
        }
      }
      this._finishVixrapsPassive();
      return false;
    }

    _vixrapsPassiveOpponent(ownerKey, pending) {
      if (ownerKey === 'player') {
        if (pending && pending.phase === 'PLAYER_DEFEND') {
          const atkKey = this.s.activeAttacker === 'ai2' ? 'ai2' : 'ai';
          return this.s[atkKey] || this.s.ai;
        }
        const targetKey = this.s.attackTarget || 'ai';
        return this.s[targetKey] || this.s.ai;
      }
      return this.s.player;
    }

    _finishVixrapsPassive() {
      const pending = this.s && this.s.pendingVixrapsPassive;
      if (!pending) return false;
      const ownerKey = pending.owner === 'ai2' ? 'ai2' : pending.owner === 'ai' ? 'ai' : 'player';
      const entity = this.s[ownerKey];
      if (entity) this.heal(entity, 2, 'passive');
      const opponent = this._vixrapsPassiveOpponent(ownerKey, pending);
      if (opponent && opponent.alive !== false) this.burn(opponent, 1);
      this.emit('desc', (entity && entity.name || 'Vixraps') + '被动：' + (pending.discarded ? '弃掉1张牌，' : '') + '恢复2点生命并施加1层灼伤');
      this.s.pendingVixrapsPassive = null;
      if (ownerKey === 'player') {
        this.s.forcedDiscard = false;
        this.s.selectedCard = -1;
        this.s.selectedCards = [];
        this.s.phase = pending.phase || 'PLAYER_PLAY';
        this.s.busy = false;
      }
      return true;
    }
    beginForesee(who) {
      if (who !== 'player') return;
      if (!this.deck.length) this.refillDeckIfNeeded('player');
      const cards = this.deck.slice(-5).reverse();
      if (!cards.length) { this.emit('desc', '牌库为空，无法预知'); return; }
      this.s.pendingForesee = cards.map(card => cp(card));
      this.s.pendingDialog = 'foresee';
      this.emit('desc', '查看牌库顶' + cards.length + '张牌，选择要弃置的牌');
    }
    resolveForesee(indices) {
      const cards = this.s.pendingForesee;
      if (this.s.pendingDialog !== 'foresee' || !Array.isArray(cards)) throw Error('当前没有预知选择');
      if (!Array.isArray(indices) || indices.some(i => !Number.isInteger(i) || i < 0 || i >= cards.length) || new Set(indices).size !== indices.length) throw Error('无效的预知选择');
      const discarded = new Set(indices);
      const top = this.deck.slice(-cards.length).reverse();
      if (top.length !== cards.length || top.some((card, i) => card.uid && cards[i].uid && card.uid !== cards[i].uid)) throw Error('牌库已变化，请重新选择');
      this.deck.splice(this.deck.length - cards.length, cards.length);
      const keep = top.filter((_, i) => !discarded.has(i));
      const dropped = top.filter((_, i) => discarded.has(i));
      this.deck.push(...keep.reverse());
      for (const card of dropped) if (card.isWhite || card.isBlack) delete card.chosenColor;
      this.discardBottom.unshift(...dropped.reverse());
      this.s.pendingForesee = null;
      this.s.pendingDialog = null;
      this._flushPendingKnightChaos();
      this.emit('desc', '预知完成：保留' + keep.length + '张，弃置' + dropped.length + '张');
      this._tickBomb('player');
      return this.check();
    }
    useItem(c,owner,target,w){if(c.foresee)this.beginForesee(w);if(c.potion)this.heal(owner,this.s.isAdventure&&w!=='player'?3:5);if(c.greenMagic||c.magicColor==='green'){this.heal(owner,w!=='player'&&this._isAdventureBoss(owner)?5:3);this.clearDebuffs(owner)}else if(c.magic||c.magicColor==='purple'){this.heal(owner,w!=='player'&&this._isAdventureBoss(owner)?5:3);this.clearPositiveBuffs(target);}if(c.drawThree)this.draw(w,3,true);if(c.drawTwo)this.draw(w,2,true);if(c.purify&&w==='player'&&this._hasPurifyableBuff(owner)){this.s.pendingDialog='purify'}else if(c.purify)this.clean(owner);if(c.superPurify&&w==='player'){this.s.pendingDialog='superPurify'}else if(c.superPurify){let ownerDeb=owner.burn+owner.bleed+(owner.poison||0)+(owner.frozen?1:0)+(owner.blind||0)+(owner.bomb||0)+(owner.lush||0),targetGuard=target?target.guard:0;if(targetGuard>=2&&ownerDeb<2)this.clean(target,true);else this.clean(owner,true);}if(c.swapHand){[this.h.player,this.h.ai]=[this.h.ai,this.h.player];if(this.s.isAdventure)this.h.player.forEach(card=>{if(card)card.npcCard=true;});}      if(c.shuffleToDeck){this._shuffleDiscardIntoDeck();this.emit('desc','弃牌库已洗回牌堆')}}
    effect(n,v,c,a,t){
      let d=0,skip=false,unblock=false,owner=a===this.s.player?'player':(this.s.is1v2&&a===this.s.ai2?'ai2':'ai'),target=owner==='player'?this._who(t):'player';
      const silent={silent:true},burn=q=>this.burn(t,q,silent),burnSelf=q=>this.burn(a,q),burnTarget=(x,q)=>this.burn(x||t,q,silent),bleed=q=>this.bleed(t,q,silent),poison=q=>this.poison(t,q,silent),guard=q=>this.addGuard(a,q),fly=q=>{const before=a.fly||0;const S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.add(a,'fly',q);else a.fly=Math.min(2,before+(Number(q)||0));const added=(a.fly||0)-before;if(added>0)this.emit('buff','+'+added+'[飞翔]',null,{who:owner,kind:'fly',stacks:a.fly})},takeReveal=label=>{let r=this.reveal(label,owner);if(r)this.h[owner].push(r);return r};
      let helpers={burn, burnSelf, burnTarget, bleed,poison,guard,fly,takeReveal,heal:(x,n,k)=>this.heal(x,n,k),draw:(w,n,an)=>this.draw(w,n,an),clearDebuffs:x=>this.clearDebuffs(x),clearPositiveBuffs:x=>this.clearPositiveBuffs(x),hurt:(x,n,k)=>this.hurt(x,n,k),blind:(x,o)=>this.blind(x,o),thorns:(x,n,o)=>this.thorns(x,n,o),sandblind:(x,n,o)=>this.sandblind(x,n,o),quicksand:(x,n,o)=>this.quicksand(x,n,o),magmaVein:(x,n,o)=>this.magmaVein(x,n,o),iceSeal:(x,o)=>this.iceSeal(x,o)};
      let m=CharacterRegistry.get(n);
      if(m){let r=this.captureAttackSkill(()=>m.effect(this,v,c,a,t,owner,helpers),n,v,a,t);if(r)return r}
      return{d,skip,unblock}
    }
    _stagePendingBlackCard(index, card, mode='attack') {
      // Color selection is a pre-play decision.  Keep the card in the hand
      // until the color is confirmed so a state refresh cannot paint a copy
      // into the attack/defense zone before the real play event is emitted.
      // The previous implementation removed the card, assigned atkCard/
      // defCard, and updated discardTop here; that caused a first "flash" in
      // the zone, followed by a second hand-to-zone animation after chooseColor.
      const played = card;
      this.s.selectedCard = index;
      this.s.pendingBlackPlay = { card: played, index, mode };
      this.s.needColorChoice = true;
      this.s.pendingDialog = 'color';
      return this.state();
    }

    cancelColorChoice() {
      const s = this.s;
      if (!s || !s.needColorChoice || s.pendingDialog !== 'color' ||
          !['PLAYER_PLAY', 'PLAYER_DEFEND'].includes(s.phase)) throw Error('当前没有可取消的选色');
      // 选色前卡牌仍在手牌/储备区，仅撤销决策，不移动牌或触发技能。
      s.pendingBlackPlay = null;
      s.pendingReserveColor = false;
      s.needColorChoice = false;
      s.pendingDialog = null;
      s.selectedCard = -1;
      s.selectedReserveIndex = null;
      s.selectedCards = [];
      return this.state();
    }

    _resumePendingBlackCard(color) {
      const pending = this.s && this.s.pendingBlackPlay;
      if (!pending || !pending.card) return null;
      let index = Math.max(0, Math.min(Number(pending.index) || 0, this.h.player.length));
      // Restore compatibility with a suspended session created before the
      // animation fix, where staging had already removed the card from hand.
      // New sessions always take the first branch and never duplicate a card.
      if (!this.h.player[index]) this.h.player.splice(index, 0, pending.card);
      const card = this.h.player[index];
      card.chosenColor = color;
      pending.card = card;
      this.s.selectedCard = index;
      this.s.needColorChoice = false;
      this.s.pendingDialog = null;
      this.s.pendingBlackPlay = null;
      return pending.mode || 'attack';
    }

    play(){
      if(this.s.pendingRedFlagRedraw || (this.s.pendingRedFlagDiscard && this.s.phase==='PLAYER_DISCARD')) throw Error('请先完成 RedFlag 技能选择');
      let i=this.s.selectedCard,c=this.h.player[i];
      if(!c)throw Error('请先选择卡牌');
      if(!this.legal(c))throw Error('颜色、点数或符号不匹配');
      let who=this.name(this.s.player);
      const needsNumberFollowup = !c.borrowedMonster && ((who==='Ryan'&&c.value===3)||(who==='Otto'&&c.value===4));
      if(c.isBlack&&!c.chosenColor)return this._stagePendingBlackCard(i,c,'attack');
      if(c.isWhite)c.chosenColor=this.effective(this.s.discardTop);
      if(needsNumberFollowup&&!this.h.player.some((x,j)=>j!==i&&x.isNumberCard)){
        this.h.player.splice(i,1); this.s.selectedCard=-1; this.s.atkCard=cp(c); this.s.atkOwner='player';
        this._rememberDiscardTopBeforePlayerAttack(); this.setDiscardTop(c); this.s.hasPlayedThisTurn=true; this._markBombPlay('player'); this._tickBomb('player');
        this.emit('desc',`${who} ${c.value}牌：没有可用的追加数字牌，自动判定为0点`,c);
        this._onAttackSkillRelease(this.s.player);
        return this.gateAdventureAttackMod(c,0,true,false);
      }
      this.h.player.splice(i,1);
      this.s.selectedCard=-1;
      this.s.atkCard=cp(c);
      this.s.atkOwner='player';
      this._rememberDiscardTopBeforePlayerAttack();
      this.setDiscardTop(c);
      this.s.hasPlayedThisTurn=true;
      this._markBombPlay('player'); this._tickBomb('player');
      if(c.borrowedMonster && typeof this.playBorrowedMonsterCard==='function') {
        if(this._onAttackSkillRelease(this.s.player))return this.gateAdventureAttackMod(c,0,true,false);
        return this.playBorrowedMonsterCard(c);
      }
      this.rememberAttackDebuffs('ai');
      let _buffBefore={bleed:this.s.ai.bleed||0,burn:this.s.ai.burn||0,poison:this.s.ai.poison||0,blind:this.s.ai.blind||0,iceSeal:this.s.ai.iceSeal||0,frozen:!!this.s.ai.frozen,sandblind:this.s.ai.sandblind||0,thorns:this.s.ai.thorns||0,quicksand:this.s.ai.quicksand||0};
      this.applySaikiPassive(this.s.player,this.s.ai,c);
      if(c.isItemCard){
        this.emit('itemEffect',this.itemEffectDesc(c,'player'),c,{effect:this.itemKind(c),who:'player'});
        if(c.trophyWhite)this.useTrophyWhite(c,this.s.ai,'player');else this.useItem(c,this.s.player,this.s.ai,'player');
        this._grantChaosOnItemPlay('player',c);
        const vixrapsPassive=c.isBlack&&this.name(this.s.player)==='Vixraps'
          ? this._beginVixrapsPassive('player',c,'PLAYER_PLAY') : false;
        if(!this.s.pendingDialog&&!vixrapsPassive)this._tickBomb('player');
        return this.check()
      }
      if(this._onAttackSkillRelease(this.s.player))return this.gateAdventureAttackMod(c,0,true,false);
      if(this._applyAdventureDefendPhaseMock(this.s.ai,c))return this.gateAdventureAttackMod(c,0,true,false);
      this._deferAttackBuffs('ai',_buffBefore);
      if(who==='Moze'&&c.value===5){this.s.pendingDialog='mozeSeven';this.s.pendingAttack=null;this.emit('desc','Moze 5牌：请选择自己或一名对手作为清除目标',c);return this.state()}
      if(who==='Ryan'&&c.value===3)return this.startRyanFive(c);
      if(who==='Leon'&&c.value===0&&this.s.isAdventure)return this.beginLeonZeroDiscard(c);
      if(who==='Chan'&&c.value===3)return this.startChanFive();
      if(who==='Otto'&&c.value===4)return this.startNumberJudge('Otto',c);
      if(this.opponentHandSkill(who,c.value)&&!(who==='Saiki'&&c.value===4&&this.s.player.hp<=30)){let p={name:who,value:c.value,owner:'player',attackCard:cp(c)};return this.resolveOpponentHandSkill(p)}
      let r=this.effect(who,c.value,c,this.s.player,this.s.ai);
      this._deferAttackBuffs('ai',_buffBefore);
      if(r.immediateBuffs)this._restoreAttackBuffs();

      this.emit('desc',`${this.s.player.name}：${r.d}点伤害${(r.skip||r.unblock||r.d<=0)?'，跳过防御':''}`,c);
      if(r.pendingPurify&&this._hasPurifyableBuff(this.s.player)){
        this.s.pendingVixrapsPurify={card:cp(c),damage:r.d,skip:!!r.skip,unblock:!!r.unblock,opts:{isDrain:!!(r.isDrain||r.drain),aoeTargets:r.aoeTargets,aoeDamage:r.aoeDamage,hypothermiaTarget:r.hypothermiaTarget,hypothermiaAmount:r.hypothermiaAmount}};
        this.s.pendingDialog='purify';
        this.s.busy=false;
        return this.check();
      }
      return this.gateAdventureAttackMod(c,r.d,r.skip,r.unblock,0,{isDrain:!!(r.isDrain||r.drain),aoeTargets:r.aoeTargets,aoeDamage:r.aoeDamage,hypothermiaTarget:r.hypothermiaTarget,hypothermiaAmount:r.hypothermiaAmount})
    }
    countMozePurgeStacks(entity, polarity){
      const registry=Combat.StatusRegistry;
      return registry.all.reduce((total, status) => {
        if(status.polarity!==polarity || status.cleanse==='never') return total;
        return total+(Number(registry.amount(entity,status.id))||0);
      },0);
    }
    resolveMozeSevenChoice(choice){
      if(!this.s || this.s.pendingDialog!=='mozeSeven')throw Error('当前没有待处理的 Moze 5牌选择');
      const selected=choice&&typeof choice==='object'?(choice.target||choice.choice):choice;
      // 1v1/1v2 share the same target-row dialog: player clears self debuffs,
      // ai/ai2 clears that opponent's positive buffs. Legacy string choices remain valid.
      const isTargetChoice=['player','ai','ai2'].includes(selected);
      const targetKey=isTargetChoice?selected:(this.s.is1v2?(this.s.attackTarget||'ai'):'ai');
      const target=this.s[targetKey];
      let cleared=0,desc;
      if((isTargetChoice&&targetKey!=='player')||selected==='opponentBuff'){
        if(!target||!target.alive)throw Error('选择的对手已出局');
        cleared=this.countMozePurgeStacks(target,'buff');
        this.clearPositiveBuffs(target);
        desc=`清除${target.name||'对手'}所有正面buff`;
      }else if((isTargetChoice&&targetKey==='player')||selected==='debuff'){
        const self=this.s.player;
        cleared=this.countMozePurgeStacks(self,'debuff');
        this.clearDebuffs(self);
        desc='清除自身所有负面buff';
      }else throw Error('无效的 Moze 5牌选择');
      // In 1v2, choosing an opponent also chooses where the single-target
      // damage lands.  Choosing yourself only changes the purge target and
      // keeps the attack target selected before the skill was played.
      if(this.s.is1v2&&isTargetChoice&&targetKey!=='player')this.s.attackTarget=targetKey;
      this.s.pendingDialog=null;
      const damage=3+cleared;
      this.emit('desc',`Moze 5牌：${desc}，清除${cleared}层，造成${damage}点伤害`,this.s.atkCard);
      return this.gateAdventureAttackMod(this.s.atkCard,damage,false,false);
    }
    startRyanFive(card){
      this.s.pendingFiveChoice=true;
      this.s.fiveChoiceCard=cp(card);
      this.s.pendingAttack=null;
      this.s.selectedCard=-1;
      this.s.phase='PLAYER_FIVE_CHOICE';
      this.s.busy=false;
      this.emit('desc','Ryan 3牌：请再选择一张数字牌，然后选择恢复或进攻',card);
      return this.check()
    }
    finishRyanFive(chooseDamage){
      if(this.s.phase!=='PLAYER_FIVE_CHOICE'||!this.s.pendingFiveChoice)throw Error('当前没有待处理的 Ryan 3牌');
      let i=this.s.selectedCard,second=this.h.player[i];
      if(!second)throw Error('请先选择一张数字牌');
      if(!second.isNumberCard)throw Error('Ryan 3牌的第二张牌必须是数字牌');
      if(second.isWhite)second.chosenColor=this.effective(this.s.discardTop);
      this.h.player.splice(i,1);
      this.s.selectedCard=-1;
      this.s.pendingFiveChoice=false;
      this.s.fiveChoiceCard=null;
      this.s.revealCards=[cp(second)];
      this.emit('reveal',`Ryan 3牌追加${this.cardText(second)}并置于弃牌库底`,second,{who:'player',from:'hand',fromOwner:'player',handIndex:i});
      this.discardWithEvent(second,'player',{from:'reveal',faceUp:true,desc:`Ryan 3牌将${this.cardText(second)}置于弃牌库底`});
      let amount=second.value+3;
      if(chooseDamage&&amount>0){
        this.emit('desc',`Ryan 3牌选择进攻：造成${amount}点伤害`,second);
        return this.gateAdventureAttackMod(second,amount,false,false,1800);
      }
      if(!chooseDamage)this.heal(this.s.player,amount);
      this.s.pendingAttack=null;
      this.s.phase='AI_DEFEND';
      this.s.busy=true;
      this.emit('desc',chooseDamage?'Ryan 3牌追加0：本次进攻没有伤害':`Ryan 3牌选择恢复：恢复${amount}点生命`,second);
      this.later(()=>{this.afterAttack();this.check()},1700);
      return this.check()
    }
    startNumberJudge(type,card){
      this.s.pendingNumberJudge={type,attackCard:cp(card)};
      this.s.pendingAttack=null;
      this.s.selectedCard=-1;
      this.s.phase='SAIKI_SIX_JUDGE';
      this.s.busy=false;
      this.emit('desc','Otto 4牌：请选择一张数字牌进行判定',card);
      return this.check()
    }
    finishNumberJudge(){
      let pending=this.s.pendingNumberJudge,i=this.s.selectedCard,second=this.h.player[i];
      if(this.s.phase!=='SAIKI_SIX_JUDGE'||!pending)throw Error('当前没有待处理的数字判定');
      if(!second||!second.isNumberCard)throw Error('请选择一张数字牌');
      if(second.isWhite)second.chosenColor=this.effective(pending.attackCard);
      this.h.player.splice(i,1);
      this.s.selectedCard=-1;
      this.s.pendingNumberJudge=null;
      this.s.revealCards=[cp(second)];
      this.emit('reveal',`${pending.type} 数字判定：${this.cardText(second)}`,second,{who:'player',from:'hand',fromOwner:'player',handIndex:i});
      if(pending.type==='Otto'){
        this.discardToBottom(second,'player');
        this.emit('discard',`Otto 4牌将${this.cardText(second)}置于弃牌库底`,second,{who:'player',from:'reveal',destination:'bottom'});
        const amount=second.value+2;
        if(second.isWhite){
          this.heal(this.s.player,amount);
          if(this.s.player.crit<3)this.s.player.crit++;
          this.emit('buff','+1[暴击]',null,{who:'player',kind:'crit',stacks:this.s.player.crit});
          this.emit('desc',`Otto 4牌：${this.cardText(second)}为白牌，恢复${amount}点+1层暴击，跳过防御`);
          this.s.phase='AI_DEFEND';this.s.busy=true;
          this.later(()=>{this.afterAttack();this.check()},1700);
          return this.check()
        }
        const damage=amount;
        this.emit('desc',`Otto 4牌：${this.cardText(second)}造成${damage}点伤害`,second);
        if(damage>0)return this.gateAdventureAttackMod(second,damage,false,false,1800);
        this.s.pendingAttack=null;this.s.phase='AI_DEFEND';this.s.busy=true;
        this.later(()=>{this.afterAttack();this.check()},1500);
        return this.check()
      }
      throw Error('无效的判定类型');
    }
    startChanFive(){this.hurt(this.s.player,2);if(!this.s.isAdventure)this.refillDeckIfNeeded('player');let cards=[];for(let i=0;i<5&&this.deck.length;i++)cards.push(this.deck.pop());this.s.chanFiveCards=cp(cards);this.s.phase='CHAN_FIVE_REORDER';this.s.busy=false;this.emit('desc',`Chan 3牌：消耗2点生命，查看牌库顶${cards.length}张并排序`);if(!cards.length){if(this.s.isAdventure)return this.gateAdventureAttackMod(this.s.atkCard,0,true,false,1200);this.s.phase='AI_DEFEND';this.s.busy=true;this.later(()=>{this.afterAttack();this.check()},1200)}return this.check()}
    finishChanFive(order){let cards=this.s.chanFiveCards;if(!cards||!cards.length)throw Error('当前没有需要排序的牌');let ids=String(order||'').split(',').map(Number);if(ids.length!==cards.length||new Set(ids).size!==cards.length||ids.some(i=>i<0||i>=cards.length))ids=cards.map((_,i)=>i);let arranged=ids.map(i=>cards[i]);for(let i=arranged.length-1;i>=0;i--)this.deck.push(arranged[i]);this.s.chanFiveCards=null;this.draw('player',2,true);this.emit('desc','Chan 3牌：排序完成，抽取新的牌库顶2张牌并跳过防御');if(this.s.isAdventure)return this.gateAdventureAttackMod(this.s.atkCard,0,true,false,1700);this.s.phase='AI_DEFEND';this.s.busy=true;this.later(()=>{this.afterAttack();this.check()},1700);return this.check()}
    startOttoFour(card){
      let targetKey=this.s.is1v2?(this.s.attackTarget||'ai'):'ai';
      this.refillDeckIfNeeded();let c1=this.deck.length?this.deck.pop():null;
      this.refillDeckIfNeeded();let c2=this.deck.length?this.deck.pop():null;
      this.s.revealCards=[];if(c1)this.s.revealCards.push(cp(c1));if(c2)this.s.revealCards.push(cp(c2));
      this.emit('reveal',`Otto 6牌：翻开牌库顶${this.s.revealCards.length}张牌判定`,c1||c2||null,{who:'player',from:'deck',cards:cp(this.s.revealCards)});
      let d=0,skip=false,unblock=false;
      if(c1&&c2){
        if(c1.isItemCard&&c2.isItemCard){d=3;skip=true;unblock=true;this.emit('desc','Otto 6牌：两张道具牌，吸取3点生命（不可防御）')}
        else if(c1.isItemCard||c2.isItemCard){let nc=c1.isItemCard?c2:c1;d=nc.value;unblock=true;this.emit('desc',`Otto 6牌：1张道具牌，造成${d}点伤害（不可防御）`)}
        else{d=c1.value+c2.value;this.emit('desc',`Otto 6牌：两张数字牌，造成${d}点伤害`)}
      }else if(c1){
        if(c1.isItemCard){d=3;skip=true;unblock=true;this.emit('desc','Otto 6牌：仅1张道具牌，吸取3点生命（不可防御）')}
        else{d=c1.value;this.emit('desc',`Otto 6牌：仅1张数字牌，造成${d}点伤害`)}
      }
      if(c2)this.deck.push(c2);if(c1)this.deck.push(c1);
      this.emit('desc','Otto 6牌：判定完毕，两张牌放回牌库顶');
      return this.gateAdventureAttackMod(card,d,skip,unblock,0,{isDrain:!!skip})
    }
    resolveRandomOpponentCard(){return this.resolveOpponentHandCard()}
    resolveOpponentHandCard(){let p=this.s.pendingOpponentSkill,targetKey=this.opponentHandTarget(p||{}),target=this.s[targetKey],hand=this.h[targetKey]||[],i=this.s.selectedAICard;if(!p||i<0||!hand[i])throw Error('缺少待处理的对手手牌');
      if(p.name==='RedFlag'&&p.value===5){
        this.s.selectedAICard=-1;
        const damage=CharacterRegistry.get('RedFlag').judgeOpponentHand(this,targetKey,i);
        return this.finishOpponentAttack(p,damage);
      }
      let chosen=hand.splice(i,1)[0];
      // Only Adventure NPC cards carry the monster-white marker. In online
      // PvP the opponent hand belongs to another human, so retaining this
      // flag makes a transferred white card render with the NPC badge.
      if(this.s.isAdventure||this.isAdventureBattle) chosen.npcCard=true; else delete chosen.npcCard;
      this.s.selectedAICard=-1;this.s.revealCards=[cp(chosen)];this.emit('reveal',`${p.name} ${p.value}牌抽取对手手牌判定`,chosen,{who:targetKey,fromOwner:targetKey,from:'hand',handIndex:i});let d=0,skip=false,unblock=false,keep=false;
      if(p.name==='Chan'&&p.value===5){if(this.s.isAdventure){this.discardWithEvent(chosen,targetKey,{from:'reveal',faceUp:true,desc:`Chan 5牌弃掉${this.cardText(chosen)}`});this.emit('desc',`Chan 5牌：弃掉${this.cardText(chosen)}，造成6点伤害`);return this.finishOpponentAttack(p,6,false,false)}this.s.chanSevenKeepMode=true;this.s.chanSevenChosenCard=cp(chosen);this.s.phase='PLAYER_SEVEN_CHOICE';this.s.busy=false;this.emit('desc','Chan 5牌：选择将抽到的牌加入手牌或弃掉');return this.state()}
      if(p.name==='Saiki'&&p.value===4){this.discardWithEvent(chosen,targetKey,{from:'reveal',faceUp:true,desc:`Saiki 4牌弃掉${this.cardText(chosen)}`});this.emit('desc',`Saiki 4牌：弃掉${this.cardText(chosen)}，造成4点伤害${this.s.isAdventure?'（冒险模式）':''}`);return this.finishOpponentAttack(p,4,false,false)}
      if(p.name==='Saiki'&&p.value===3){if(this.s.isAdventure){this.discardWithEvent(chosen,targetKey,{from:'reveal',faceUp:true,desc:`Saiki 3牌弃掉${this.cardText(chosen)}`});this.emit('desc',`Saiki 3牌：弃掉${this.cardText(chosen)}，造成2点伤害${this.effective(p.attackCard)==='YELLOW'?'并施加1层流血':''}`);return this.finishOpponentAttack(p,2,false,false)}this.s.saikiThreeDrawn=cp(chosen);this.s.phase='SAIKI_THREE_CHOICE';this.s.busy=false;this.emit('desc','Saiki 3牌：选择将抽到的牌加入手牌或弃掉');return this.state()}
      if(p.name==='Leon'&&p.value===5){this.burn(target,2);this.discardWithEvent(chosen,targetKey,{from:'reveal',faceUp:true,desc:`Leon 5牌弃掉${this.cardText(chosen)}`});this.emit('desc',`Leon 5牌：对手灼伤+2并弃掉${this.cardText(chosen)}，造成6点伤害`);return this.finishOpponentAttack(p,6,false,false)}
      if(p.name==='Moze'&&p.value===3){keep=!this.s.isAdventure;if(this.s.isAdventure)this.discardWithEvent(chosen,targetKey,{from:'reveal',faceUp:true,desc:`Moze 3牌弃掉${this.cardText(chosen)}`});if((!this.s.isAdventure||!chosen.isItemCard)&&(chosen.isBlack||chosen.isWhite||this.effective(chosen)==='GREEN'))d=4;else{this.heal(this.s.player,2);this.addGuard(this.s.player,2);skip=true}this.emit('desc',(d?'Moze 3牌判定：4点伤害':'Moze 3牌判定：恢复2点并获得2层守护')+(this.s.isAdventure?'（弃掉）':''))}
      if(keep)this.h.player.push(chosen);return this.finishOpponentAttack(p,d,skip,unblock)}
    chanSevenChoice(keep){let p=this.s.pendingOpponentSkill,c=this.s.chanSevenChosenCard;if(!p||!this.s.chanSevenKeepMode||!c)throw Error('当前没有待处理的 Chan 5牌');const owner=this.s.isAdventure?this.opponentHandTarget(p):'player';if(this.s.isAdventure)keep=false;if(keep)this.h.player.push(c);else this.discardWithEvent(c,owner,{from:'reveal',faceUp:true,desc:`Chan 5牌弃掉${this.cardText(c)}`});this.s.chanSevenKeepMode=false;this.s.chanSevenChosenCard=null;this.emit('desc',`Chan 5牌：${keep?'加入手牌':'弃掉'}${this.cardText(c)}`);return this.finishOpponentAttack(p,6,false,false)}
    saikiThreeChoice(keep){let p=this.s.pendingOpponentSkill,c=this.s.saikiThreeDrawn;if(!p||!c)throw Error('当前没有待处理的 Saiki 3牌');if(keep)this.h.player.push(c);else this.discardWithEvent(c,'player',{from:'reveal',faceUp:true,desc:`Saiki 3牌弃掉${this.cardText(c)}`});this.s.saikiThreeDrawn=null;this.emit('desc',`Saiki 3牌：${keep?'加入手牌':'弃掉'}${this.cardText(c)}，造成2点伤害${this.effective(p.attackCard)==='YELLOW'?'并施加1层流血':''}`);return this.finishOpponentAttack(p,2,false,false)}
    chanFourSwap(){let targetKey=this.s.is1v2?(this.s.attackTarget||'ai'):'ai',i=this.s.selectedCard,drawn=this.s.chanFourSwapDrawn;if(!this.s.chanFourSwapMode||!drawn)throw Error('当前没有可交换的牌');if(i<0||!this.h.player[i])throw Error('请选择自己的一张手牌用于交换');let own=this.h.player.splice(i,1)[0];this.h[targetKey].push(own);this.h.player.push(drawn);this.s.selectedCard=-1;this.s.chanFourSwapMode=false;this.s.chanFourSwapDrawn=null;this.emit('desc',`Chan 4牌：${this.cardText(drawn)} 与 ${this.cardText(own)} 完成交换`);this.afterAttack();return this.check()}
    chanFourDiscard(){let drawn=this.s.chanFourSwapDrawn;if(!this.s.chanFourSwapMode||!drawn)throw Error('当前没有可弃掉的牌');let targetKey=this.s.is1v2?(this.s.attackTarget||'ai'):'ai';this.s.chanFourSwapMode=false;this.s.chanFourSwapDrawn=null;this.discardWithEvent(drawn,targetKey,{from:'reveal',faceUp:true,desc:`Chan 4牌弃掉${this.cardText(drawn)}`});this.emit('desc',`Chan 4牌：弃掉${this.cardText(drawn)}，造成2点伤害并跳过防御`);return this.gateAdventureAttackMod(drawn,2,true,false)}
    defend(skip=false){
      if(this.s.phase==='REDFLAG_REDRAW_CHOICE')throw Error('请选择是否更换手牌');
      let d=this.s.pendingAttack.damage,triggeredDefense=!skip;
      if(skip){this.s.hasPlayedBlackDefend=false;this.emit('desc',`玩家选择跳过防御，${d}点伤害待结算`)}
      else{
        let i=this.s.selectedCard,c=this.h.player[i];
        if(!c)throw Error('请选择防御牌');
        if(!this.legal(c,true))throw Error('该牌不能用于防御');
        let incomingCard=this.s.atkCard||this.s.discardTop,inheritedColor=this.effective(this.s.discardTop||incomingCard);
        if(this._freezeBlocksDefend(this.s.player,incomingCard))throw Error('冷冻状态无法防御蓝色攻击');
        if(c.isBlack&&!c.chosenColor)return this._stagePendingBlackCard(i,c,'defend');
        if(c.isWhite)c.chosenColor=inheritedColor;
        this.h.player.splice(i,1);this.s.selectedCard=-1;
        this.s.defCard=cp(c);this.s.defOwner='player';this.setDiscardTop(c);
        this._markBombPlay('player'); this._tickBomb('player');
        this._animatedPlayerAttack=this.s.atkCard;
        if(c.trophyWhite&&(c.trophyEffect==='zero'||(window.AdventureRegistry&&c.trophyName&&(window.AdventureRegistry.getItem(c.trophyName)||{}).trophyEffect==='zero'))){
          this.s.hasPlayedBlackDefend=false;
          this.emit('defend',`白色牌指定${this.colorName(c.chosenColor||c.color)}，释放防御0技能`,c);
          this.emit('colorChoice',`白色道具牌自动指定${this.colorName(c.chosenColor)}`,c);
          this.emit('itemEffect',this.itemEffectDesc(c,'player'),c,{effect:this.itemKind(c),who:'player'});
          this.useTrophyWhite(c,this.s.ai,'player');
          d=Math.max(0,Number(this.s.pendingAttack&&this.s.pendingAttack.damage)||0);
          if(d&&this.playerNeedsAvoidChoice()){this.askGuard(d,this.s.player.bleed);return this.check()}
          this.s.phase='AI_TURN';
          this.deferSettlement('AI_ATTACK',d,0);
          return this.check()
        }
        if(c.isItemCard){
          this.s.hasPlayedBlackDefend=true;this.s.phase='PLAYER_DEFEND';this.s.busy=false;
          let bridgeLabel=c.isBlack?'黑牌':c.isWhite?'白色':'道具';
          this.emit('defend',`${bridgeLabel}牌指定${this.colorName(c.chosenColor||c.color)}并搭桥，请继续选择防御牌`,c);
          if(c.isBlack)this.emit('colorChoice',`黑牌指定${this.colorName(c.chosenColor)}`,c);
          if(c.isWhite)this.emit('colorChoice',`白色道具牌自动指定${this.colorName(c.chosenColor)}`,c);
          this.emit('itemEffect',this.itemEffectDesc(c,'player'),c,{effect:this.itemKind(c),who:'player'});
          if(c.trophyWhite)this.useTrophyWhite(c,this.s.ai,'player');else this.useItem(c,this.s.player,this.s.ai,'player');
          this._grantChaosOnItemPlay('player',c);
          const vixrapsPassive=c.isBlack&&this.name(this.s.player)==='Vixraps'
            ? this._beginVixrapsPassive('player',c,'PLAYER_DEFEND') : false;
          if(!this.s.pendingDialog&&!vixrapsPassive)this._tickBomb('player');
          return this.check()
        }
        this.s.hasPlayedBlackDefend=false;
        let n=this.name(this.s.player),v=c.value,b=0,desc='';
        this.emit('defend',`玩家打出${n} ${v}牌，触发防御技能`,c);
        let judged=this.defenseJudge('player',c,d);
        if(judged){d=Math.max(0,Number(judged.remaining)||0);desc='防御判定完成'}
        else{let m=CharacterRegistry.get(n);if(m){let r=m.defend(this,n,v,d,c,this.s.player,this.s.ai,'player',inheritedColor,{hurt:(x,n,b)=>this.hurt(x,n,b),heal:(x,n,k)=>this.heal(x,n,k),draw:(w,n,an)=>this.draw(w,n,an),burn:(x,n)=>this.burn(x,n),bleed:(x,n)=>this.bleed(x,n),poison:(x,n)=>this.poison(x,n),counter:(x,n)=>this.counterAttack(this.s.player,x,n),cancelAttackDebuffs:(o,r)=>this.cancelAttackDebuffs(o,r),clearDebuffs:x=>this.clearDebuffs(x),addGuard:(x,n)=>this.addGuard(x,n)});if(r){d=r.remaining;desc=r.desc}}if(desc===''){b=c.value===1?Math.ceil(d/2):0;d=Math.max(0,d-b);desc=`抵消${b}点伤害，剩余${d}点待结算`}}
        if(!judged)this.emit('desc',desc)
      }
      if(d&&this.playerNeedsAvoidChoice()){this.askGuard(d,this.s.player.bleed);return this.check()}
      this.s.phase='AI_TURN';
      this.deferSettlement('AI_ATTACK',d,triggeredDefense&&this.s.defCard&&this.s.defCard.isNumberCard&&this.s.defCard.value<=2?this.s.player.bleed:0);
      return this.check()
    }
    _recycleAttackCardToHand(){
      const pending=this.s.pendingAttack;
      const card=pending&&pending.recycleAttackCard;
      if(!card||this.s.atkOwner!=='player'||card.borrowedMonster)return;
      pending.recycleAttackCard=null;
      const uid=card.uid;
      const match=c=>{
        if(!c)return false;
        if(uid&&c.uid)return c.uid===uid;
        if(typeof this._sameCard==='function')return this._sameCard(c,card);
        return uid?c.uid===uid:(c.value===card.value&&c.color===card.color&&!c.isItemCard);
      };
      const restoreTop=()=>{
        const before=pending.discardTopBeforeAttack;
        if(before!==undefined)return before?cp(before):null;
        return null;
      };
      let pulled=null;
      const pile=typeof this._pile==='function'?this._pile('player'):null;
      if(pile&&Array.isArray(pile.discard)){
        for(const list of [pile.discard,pile.deck,pile.hand]){
          if(!Array.isArray(list))continue;
          for(let i=list.length-1;i>=0;i--){
            if(match(list[i])){pulled=list.splice(i,1)[0];break;}
          }
          if(pulled)break;
        }
        if(pulled){
          const before=restoreTop();
          const recordedOwner=pending.discardTopBeforeAttackOwner;
          let restored=null,restoredOwner=null;
          if(before){
            const owners=recordedOwner?[recordedOwner]:['player','ai','ai2'];
            const seen=new Set();
            for(const owner of owners){
              const source=this._pile(owner);
              if(!source||seen.has(source))continue;
              seen.add(source);
              const same=c=>c&&(before.uid&&c.uid?before.uid===c.uid:this._sameCard(c,before));
              for(const list of [source.discard,source.deck,source.hand]){
                if(!Array.isArray(list))continue;
                const index=list.findIndex(same);
                if(index<0)continue;
                restored=list.splice(index,1)[0];
                Object.assign(restored,before);
                source.discard.push(restored);
                restoredOwner=owner;
                break;
              }
              if(restored)break;
            }
          }
          if(restored||!before){
            this.s.discardTop=restored?cp(restored):null;
            this.tableTopOwner=restoredOwner;
            this.s.discardTopOwner=restoredOwner;
          }else{
            this.emit('desc','垃圾回收：原弃牌库顶已不在牌库中，保留当前有效库顶');
            if(this.s.discardTop&&match(this.s.discardTop)){
              const fallback=pile.discard[pile.discard.length-1]||null;
              this.s.discardTop=fallback?cp(fallback):null;
              this.tableTopOwner=fallback?'player':null;
              this.s.discardTopOwner=this.tableTopOwner;
            }
          }
          this.s.diceRoll=null;
        }
      }else{
        const bottom=this.discardBottom||[];
        for(let i=bottom.length-1;i>=0;i--){
          if(match(bottom[i])){pulled=bottom.splice(i,1)[0];break;}
        }
        if(!pulled&&this.s.discardTop&&match(this.s.discardTop)){
          pulled=cp(this.s.discardTop);
          this.s.discardTop=restoreTop();
          this.s.diceRoll=null;
        }
      }
      if(!pulled)return;
      this.h.player.push(pulled);
      this.emit('attackRecycle','垃圾回收：收回'+this.cardText(pulled),pulled,{who:'player',card:pulled});
    }
    afterAttack(){let target=this.s.attackTarget||'ai';this._tickBomb(target);this._tickBomb('player');if(typeof this.applyPendingVixrapsBurnSettle==='function')this.applyPendingVixrapsBurnSettle();let optionalDiscard=!!this.s.mayDiscardAfterSkill;if(this.s.pendingAttack&&this.s.pendingAttack.recycleAttackCard)this._recycleAttackCardToHand();delete this.s.discardTopBeforePlayerAttack;delete this.s.discardTopOwnerBeforePlayerAttack;if(this.s.atkOwner)this._grantChaosIfKnight(this.s.atkOwner);this.s.pendingAttack=null;this.s.queuedCounterHits=[];this.s.counterAvoidance=false;this.s.pendingPlayerAttackRemaining=null;this.s.pendingPlayerAttackBleed=0;this.s.pendingSkillStatuses=[];this.s.pendingTransferDebuffsFrom=null;this.s.pendingDamageFormula=null;this.s.pendingFiveChoice=false;this.s.fiveChoiceCard=null;this.s.pendingNumberJudge=null;this.s.pendingAttackMod=null;this.s.attackDebuffSnapshot=null;this.s.opponentHandTarget=null;this.s.defenseSkipped=false;this.s.unblockDefend=false;this.s.atkCard=this.s.defCard=null;this.s.atkOwner=this.s.defOwner=null;this.s.revealCards=[];if(this.s.pendingKrakenDefendDiscard){if(this.s.player&&this.s.player.alive&&(this.h.player||[]).length){this.s.phase='PLAYER_DISCARD';this.s.busy=false;this.s.forcedDiscard=true;this.s.selectedCard=-1;this.s.selectedCards=[];this.emit('desc','防御0：请选择1张手牌弃掉');return}else{this.s.pendingKrakenDefendDiscard=false;if(!(this.h.player||[]).length)this.emit('desc','无手牌可弃')}}if(this.openRedFlagDefenseDiscard('player'))return;if(this._openSerenitySixDiscardIfPending())return;if(this._openHypothermiaDiscardIfPending(this.s.hypothermiaDiscardResume||'PLAYER_PLAY'))return;this.s.phase=optionalDiscard?'PLAYER_DISCARD':'PLAYER_PLAY';this.s.busy=false;if(optionalDiscard){this.s.forcedDiscard=false;this.s.selectedCard=-1;this.s.selectedCards=[]}}
    _grantChaosForCard(ch,card){if(!ch||!ch.alive||this.name(ch)!=='Knight')return;if(!card)return;if(card.isItemCard&&!card.isWhite)return;let color=this.effective(card);if(!C.includes(color))return;let key='chaos_'+color.toLowerCase();if(ch[key])return;let S=window.FurryGame&&window.FurryGame.StatusService;if(S)S.set(ch,key,true);else ch[key]=true;const who=this._who(ch);this.emit('buff','[混沌-'+this.colorName(color).replace('色','')+']',null,{who,kind:key,stacks:1});this.emit('desc',ch.name+'获得[混沌-'+this.colorName(color)+']',card)}
    _grantChaosIfKnight(who){this._grantChaosForCard(this.s[who],this.s.atkCard);let defWho=this.s.defOwner;if(defWho&&defWho!==who)this._grantChaosForCard(this.s[defWho],this.s.defCard)}
    _shouldDeferKnightChaos(){const d=this.s&&this.s.pendingDialog;return d==='foresee'||d==='purify'||d==='superPurify'||d==='trophyPurify'||d==='purifyCrystal'}
    _flushPendingKnightChaos(){const pending=this.s&&this.s.pendingKnightChaos;if(!pending)return;this.s.pendingKnightChaos=null;this._grantChaosForCard(this.s[pending.who],pending.card)}
    /** Item plays skip afterAttack. White-item chaos waits until purify-style choices finish. */
    _grantChaosOnItemPlay(who,card){if(!card||!card.isItemCard||!card.isWhite)return;if(this._shouldDeferKnightChaos()){this.s.pendingKnightChaos={who,card:cp(card)};return}this._grantChaosForCard(this.s[who],card)}
    fillHands(isPlayerPhase){const adapter=this._adapter();const limit=adapter&&adapter.handLimit?owner=>adapter.handLimit(this,owner):owner=>owner==='player'?(this.s.handLimit||5):5;let playerLimit=limit('player'),aiLimit=limit('ai');this.draw('player',this._drawNeedWithIceSeal('player',Math.max(0,playerLimit-this.h.player.length)),true);this.draw('ai',this._drawNeedWithIceSeal('ai',Math.max(0,aiLimit-this.h.ai.length)),true);if(isPlayerPhase)this.emit('desc','回合结束：双方按当前手牌上限补牌')}
    trimAI(){while(this.h.ai.length>5){let worst=this.chooseAIDiscard(this.h.ai),card=this.h.ai.splice(worst,1)[0];this.discardWithEvent(card,'ai',{handIndex:worst,desc:`AI手牌超限，按角色策略弃掉${this.cardText(card)}`})}}
    startAITurn(){this.s.pendingHypnosisPromote='player';this.fillHands(true);this.s.phase='AI_TURN';this.s.busy=true;this.s.activeAttacker='ai';this.s.forceEndAITurn=false;this.s.pendingAIContinue=null;this.s.atkCard=this.s.defCard=null;this.s.atkOwner=this.s.defOwner=null;this.s.selectedCards=[];this.later(()=>this.aiTurn());return this.check()}
    endTurn(){if(this.s.phase!=='PLAYER_PLAY')throw Error('当前不能结束回合');if(this.h.player.length > this.getHandLimit('player')){this.s.forcedDiscard=true;this.s.phase='PLAYER_DISCARD';this.s.selectedCard=-1;this.s.selectedCards=[];this.emit('desc',`手牌超过${this.getHandLimit('player')}张，请弃至不超过${this.getHandLimit('player')}张`);return this.state()}this.settleBurn(this.s.player);return this.startAITurn()}
    enterDiscard(){if(this.s.hasPlayedThisTurn)throw Error('本回合已出牌，不能再弃牌');this.s.forcedDiscard=false;this.s.phase='PLAYER_DISCARD';this.s.selectedCard=-1;this.s.selectedCards=[];return this.state()}
    confirmDiscard(){
      let selected=this.s.selectedCards||[];
      const vixrapsPassive=this.s.pendingVixrapsPassive;
      if(!selected.length)throw Error('请选择要弃掉的牌');
      if(vixrapsPassive&&selected.length!==1)throw Error('Vixraps被动只能弃掉1张牌');
      selected.sort((a,b)=>b-a);
      for(const i of selected)if(this.h.player[i]){
        let card=this.h.player.splice(i,1)[0];
        this.discardWithEvent(card,'player',{handIndex:i,desc:`玩家弃掉${this.cardText(card)}`});
        if(vixrapsPassive)vixrapsPassive.discarded=true;
        if(this.s.pendingHypothermiaDiscard)this._notifyHypothermiaDiscard('player');
      }
      this.s.selectedCard=-1;this.s.selectedCards=[];
      if(vixrapsPassive){
        this._finishVixrapsPassive();
        return this.check();
      }
      if(this.s.pendingHypothermiaDiscard){
        if(selected.length!==1)throw Error('失温只能弃掉1张牌');
        return this._finishHypothermiaDiscard();
      }
      if(this.s.pendingKrakenDefendDiscard){
        if(selected.length!==1)throw Error('克拉肯0牌：只能弃掉1张牌');
        return this._finishKrakenDefendDiscard();
      }
      if(this.s.pendingSerenitySixDiscard){
        if(selected.length!==1)throw Error('Serenity 6牌：只能弃掉1张牌');
        return this._finishSerenitySixDiscard();
      }
      if(this.s.mayDiscardAfterSkill){this.s.mayDiscardAfterSkill=false;this.s.phase='PLAYER_PLAY';this.emit('desc','已完成可选弃牌');return this.state()}
      if(this.s.forcedDiscard&&this.h.player.length > this.getHandLimit('player')){this.emit('desc',`仍需弃牌，手牌必须不超过${this.getHandLimit('player')}张`);return this.state()}
      this.s.forcedDiscard=false;return this.startAITurn()
    }
    cancelDiscard(){if(this.s.pendingVixrapsPassive)throw Error('Vixraps被动必须弃掉1张牌，不能取消');if(this.s.pendingDiscardBeforeDefend)throw Error('必须弃掉1张牌后再防御，不能取消');if(this.s.pendingHypothermiaDiscard)throw Error('失温必须弃掉1张牌，不能取消');if(this.s.pendingKrakenDefendDiscard)throw Error('防御0：必须弃掉1张牌，不能取消');if(this.s.pendingSerenitySixDiscard)throw Error('Serenity 6牌：必须弃掉1张牌，不能取消');if(this.s.forcedDiscard)throw Error('手牌超限，不能取消弃牌');this.s.mayDiscardAfterSkill=false;this.s.phase='PLAYER_PLAY';this.s.selectedCard=-1;this.s.selectedCards=[];return this.state()}
    aiSpecialEffect(n,v,c){let a=this.s.ai,t=this.s.player,owner=this.s.atkOwner&&this.s.atkOwner!=='player'?this.s.atkOwner:'ai',m=AIRegistry.get(n);if(!m)return null;let silent={silent:true},helpers={burnTarget:q=>this.burn(t,q,silent),burnSelf:q=>this.burn(a,q,silent),bleedTarget:q=>this.bleed(t,q,silent),gainGuard:q=>this.addGuard(a,q),healSelf:(q,k)=>this.heal(a,q,k),drawSelf:(q,an)=>this.draw(owner,q,an),clearSelf:()=>this.clearDebuffs(a),selfHand:this.h[owner],targetHand:this.h.player,owner,target:t,self:a,copy:cp};return m.specialEffect(this,n,v,c,a,t,owner,helpers,this.aiContext())}
    aiTurn(){if(!this.s.aiTurnStarted){if(this.s.pendingHypnosisPromote==null)this.s.pendingHypnosisPromote='player';this.turnStart('ai');this.s.aiTurnStarted=true;this.s.aiHasPlayed=false;if(!this.s.ai.alive)return this.check()}let _noAtkMod=this._getAdventureMod(this.name(this.s.ai));if(_noAtkMod&&_noAtkMod.noAttack){this.emit('desc',this.s.ai.name+'无进攻阶段，跳过进攻');if(typeof _noAtkMod.attackSkipEffect==='function')_noAtkMod.attackSkipEffect(this,this.s.ai,this.s.player);return this.later(()=>this.endAi(),700)}let top=this.s.discardTop,chosen=this.chooseAIPlay(top);if(!chosen){if(!this.s.aiHasPlayed&&this.h.ai.length){let dropped=this.h.ai.splice(0,this.h.ai.length);for(let i=dropped.length-1;i>=0;i--)this.discardWithEvent(dropped[i],'ai',{handIndex:i,desc:`AI无牌可出，弃掉${this.cardText(dropped[i])}`});this.emit('desc',`AI无牌可出，弃掉全部${dropped.length}张手牌`)}return this.later(()=>this.endAi(),700)}let i=this.h.ai.indexOf(chosen),c=this.h.ai.splice(i,1)[0];this.setAIWildColor(c,top,false);this.s.aiHasPlayed=true;this.s.atkCard=cp(c);this.s.atkOwner='ai';this.setDiscardTop(c,'ai');this.rememberAttackDebuffs('player');let _buffBefore={bleed:this.s.player.bleed||0,burn:this.s.player.burn||0,poison:this.s.player.poison||0,blind:this.s.player.blind||0,iceSeal:this.s.player.iceSeal||0,frozen:!!this.s.player.frozen,sandblind:this.s.player.sandblind||0,thorns:this.s.player.thorns||0,quicksand:this.s.player.quicksand||0};this.applySaikiPassive(this.s.ai,this.s.player,c);this.emit('aiPlay',`AI ${this.name(this.s.ai)} 按角色策略出牌`,c);this.announceAIColor(c);if(c.isItemCard){let kind=this.itemKind(c);this.emit('itemEffect',this.itemEffectDesc(c,'ai'),c,{effect:kind,who:'ai'});this.useItem(c,this.s.ai,this.s.player,'ai');this._grantChaosOnItemPlay('ai',c);if(c.isBlack&&this.name(this.s.ai)==='Vixraps')this._beginVixrapsPassive('ai',c,'AI_TURN');this.s.pendingAIBridge={mode:'attack',afterEventId:this.ver,effect:kind,owner:'ai'};return this.check()}if(this._onAttackSkillRelease(this.s.ai))return this._finishAISandblindMiss('ai');this._deferAttackBuffs('player',_buffBefore);let r=this.aiSpecialEffect(this.name(this.s.ai),c.value,c)||this.effect(this.name(this.s.ai),c.value,c,this.s.ai,this.s.player);this._deferAttackBuffs('player',_buffBefore);if(r.immediateBuffs)this._restoreAttackBuffs();this.s.pendingAttack={damage:r.d,unblock:r.unblock,isDrain:!!(r.isDrain||r.drain),aoeTargets:r.aoeTargets,aoeDamage:r.aoeDamage,hypothermiaTarget:r.hypothermiaTarget,hypothermiaAmount:r.hypothermiaAmount};const freezeBlock=this._freezeBlocksDefend(this.s.player,this.s.atkCard);
      if(r.d&&!r.skip){
        this._beginPlayerDefendFlow(r.d,{unblock:!!r.unblock,freezeBlock});
        return
      }
      if(r.d>0){
        this.s.phase='AI_TURN';this.s.busy=true;
        this.deferSettlement('AI_ATTACK',r.d,0);
        return this.check()
      }
      this.emit('desc',`AI ${this.name(this.s.ai)} 本次技能分支未造成伤害，跳过防御`,c);
      this._restoreAttackBuffs();
      const pa=this.s.pendingAttack;
      if((pa.hypothermiaTarget&&pa.hypothermiaAmount)||(pa.aoeTargets&&pa.aoeDamage)){
        this.performAttack({type:'aoe',target:'player',aoeTargets:pa.aoeTargets,aoeDamage:pa.aoeDamage,skipTarget:true,hypothermiaTarget:pa.hypothermiaTarget,hypothermiaAmount:pa.hypothermiaAmount});
      }
      this.s.phase='AI_TURN';this.s.busy=true;this.s.pendingAIContinue={afterEventId:this.ver};return this.check()}
    endAi(){this.trimAI();this.settleBurn(this.s.ai);this.s.turn++;this.s.phase='PLAYER_PLAY';this.s.busy=false;this.s.activeAttacker='player';this.s.pendingAttack=null;this.s.pendingAIBridge=null;this.s.pendingAIContinue=null;this.s.forceEndAITurn=false;this.s.attackDebuffSnapshot=null;this.s.atkCard=this.s.defCard=null;this.s.atkOwner=this.s.defOwner=null;this.s.revealCards=[];this.s.hasPlayedThisTurn=false;this.s.aiTurnStarted=false;this.s.aiHasPlayed=false;this.s.pendingHypnosisPromote='ai';let _hands=this.handCounts();this.silentDraws(function(){this.fillHands(false);this.turnStart('player')});this.emitDrawDiff(_hands);this.check()}
    check(){for(const k of ['player','ai']){this.s[k].alive=this.s[k].hp>0}if((!this.s.player.alive||!this.s.ai.alive)&&!this._shouldDeferGameOver()){this.s.phase='GAME_OVER';this.s.busy=false;clearTimeout(this.timer)}const result=this.state();this._checkInvariants('phase');return result}
    _allEnemiesDead(){
      if(!this.s)return false;
      const adapter=this._adapter();
      const enemies=adapter&&adapter.enemyKeys?adapter.enemyKeys(this.s):['ai'];
      return enemies.every(key=>!this.s[key]||!this.s[key].alive)
    }
    _resumeVixrapsPassiveAfterDialog() {
      if (this.s && this.s.pendingVixrapsPassive && !this.s.pendingDialog) {
        return this._resolveVixrapsPassive();
      }
      return false;
    }
    choosePurify(params={}){
      const choice=params&&typeof params==='object'?params:{kind:params};
      const pending=this.s.pendingVixrapsPurify;
      const done=choice.done===true||(choice.kind&&typeof choice.kind==='object'&&choice.kind.done===true);
      if(done){
        this.s.pendingDialog=null;this.s.pendingVixrapsPurify=null;
        this.emit('desc','净化：提前结束，未移除更多状态');
        this._flushPendingKnightChaos();
        if(pending)return this.gateAdventureAttackMod(pending.card,pending.damage,pending.skip,pending.unblock,0,pending.opts||{});
        this._resumeVixrapsPassiveAfterDialog();
        return this.state();
      }
      const kind=typeof choice.kind==='string'?choice.kind:null;
      if(!kind)throw Error('请选择要净化的状态，或点击完成');
      this.clean(this.s.player,false,kind);
      this.s.pendingDialog=null;this.s.pendingVixrapsPurify=null;
      this.emit('desc','净化移除一层'+({burn:'灼伤',freeze:'冷冻',bleed:'流血',poison:'中毒',thorns:'荆棘',sandblind:'沙盲',quicksand:'流沙',blind:'致盲',bomb:'炸弹',guard:'守护',fly:'飞翔',crit:'暴击',lush:'茂盛',parasite:'寄生',hypothermia:'失温',diving:'潜水',scorch:'炙热',bloodthirst:'嗜血',bind:'捆缚'}[kind]||'buff'));
      this._flushPendingKnightChaos();
      if(pending)return this.gateAdventureAttackMod(pending.card,pending.damage,pending.skip,pending.unblock,0,pending.opts||{});
      this._resumeVixrapsPassiveAfterDialog();
      return this.state();
    }
    later(f,ms=550){clearTimeout(this.timer);this.timer=setTimeout(()=>{try{f()}catch(e){console.error(e)}},ms)}
    dispatch(m,p={}){
      // 预知等待选择时，前端仍需确认已播放的出牌事件。
      if(this.s && this.s.pendingDialog==='foresee' && m!=='resolveForesee' && m!=='clearEvents') throw Error('请先完成预知选择');
      if(m==='chooseRedFlagRedraw')return this.chooseRedFlagRedraw(p.replace);
      if(m==='chooseLeonZeroDiscard')return this.chooseLeonZeroDiscard(p.cards);
      if(m==='characters')return this.chars();
      if(m==='selectMode'){this.mode=!!p.mode1v2;return{status:'ok'}}
      if(m==='selectCharacters')return this.start(p.player,p.ai);
      if(m==='setRevealAI'){this.s.revealAIHand=!!p.reveal;return this.state()}
      if(m==='selectCard')return this.select(p.index);
      // Opponent-hand selection is intentionally Adventure-only.  Online
      // and classic modes never accept these commands and remain random.
      if(m==='chooseAICard'){
        if(!this.s||!this.s.isAdventure)throw Error('该操作尚不适用于当前状态');
        return this.chooseOpponentCard(p.index);
      }
      if(m==='doOpponentCardConfirm'){
        if(!this.s||!this.s.isAdventure)throw Error('该操作尚不适用于当前状态');
        if(this.s.phase!=='OPPONENT_CARD_CHOICE')throw Error('当前没有待确认的对手手牌');
        return p.index == null ? this.resolveOpponentHandCard() : this.chooseOpponentCard(p.index,true);
      }
      if(m==='doPlay')return this.play();
      if(m==='doFiveHeal')return this.finishRyanFive(false);
      if(m==='doFiveDamage')return this.finishRyanFive(true);
      if(m==='doSaikiSixConfirm')return this.finishNumberJudge();
      if(m==='resolveAttackModChoice')return this.resolveAttackModChoice(p);
      if(m==='resolveAttackBuffChoice')return this.resolveAttackBuffChoice(p);
      if(m==='resolveCritChoice')return this.resolveCritChoice(p);
      if(m==='doDefend')return this.defend();
      if(m==='doSkipDefend')return this.defend(true);
      if(m==='doEndTurn')return this.endTurn();
      if(m==='doEnterDiscard')return this.enterDiscard();
      if(m==='doCancelDiscard')return this.cancelDiscard();
      if(m==='doConfirmDiscard')return this.confirmDiscard();
      if(m==='cancelColorChoice')return this.cancelColorChoice();
      if(m==='chooseColor'){
        let card=this.h.player[this.s.selectedCard];
        if(!card)throw Error('请选择要指定颜色的牌');
        card.chosenColor=p.color;this.s.needColorChoice=false;this.s.pendingDialog=null;
        if(this.s.phase==='PLAYER_DEFEND')return this.defend();
        return this.play();
      }
      if(m==='choosePurify')return this.choosePurify(p);
      if(m==='chooseSuperPurifyTarget')return this.chooseSuperPurifyTarget(p.target);
      if(m==='chooseGuard')return this.chooseGuard(p.stacks);
      if(m==='chooseFly')return this.chooseFly();
      if(m==='chooseFlyContinue')return this.chooseFlyContinue(p);
      if(m==='chooseTrophyDisarm')return this.chooseTrophyDisarm(p.target,p.index);
      if(m==='chooseTrophyPurify')return this.chooseTrophyPurify(p);
      if(m==='doChanSevenKeep')return this.chanSevenChoice(true);
      if(m==='doChanSevenDiscard')return this.chanSevenChoice(false);
      if(m==='doSaikiThreeKeep')return this.saikiThreeChoice(true);
      if(m==='doSaikiThreeDiscard')return this.saikiThreeChoice(false);
      if(m==='doChanFourSwap')return this.chanFourSwap();
      if(m==='doChanFourDiscard')return this.chanFourDiscard();
      if(m==='resolveForesee')return this.resolveForesee(p.indices);
      if(m==='chanFiveReorder')return this.finishChanFive(p.order);
      if(m==='clearEvents'){
        let through=Number(p.throughId);
        if(Number.isFinite(through))this.acknowledgeEvents(through);else this.events=[];
        return{ok:true,remaining:this.events.length};
      }
      if(m==='restart'){clearTimeout(this.timer);this.pendingSettlement=null;this.s=null;return this.state()}
      throw Error('该操作尚不适用于当前状态');
    }
  }
  Engine.prototype.aiDefend=function(atk,d){
    
    const asleep=!!this.s.ai.sleep;
    const frozen=this._freezeBlocksDefend(this.s.ai,atk);
    let chosen=(frozen||asleep)?null:this.chooseAIDefend(this.s.discardTop,d),i=chosen?this.h.ai.indexOf(chosen):-1;if(i>=0){let top=this.s.discardTop,c=this.h.ai.splice(i,1)[0];if(c.isBlack)c.chosenColor=this.h.ai.find(q=>!q.isBlack&&!q.isWhite&&q.value<=2)?.color||this.chooseAIColor();else this.setAIWildColor(c,top,false);this.s.defCard=cp(c);this.s.defOwner='ai';this.setDiscardTop(c);if(c.isItemCard){this.emit('aiDefend','AI打出搭桥牌并立即结算道具效果',c);this.announceAIColor(c);let kind=this.itemKind(c);this.emit('itemEffect',this.itemEffectDesc(c,'ai'),c,{effect:kind,who:'ai'});this.useItem(c,this.s.ai,this.s.player,'ai');this._grantChaosOnItemPlay('ai',c);if(c.isBlack&&this.name(this.s.ai)==='Vixraps')this._beginVixrapsPassive('ai',c,'AI_DEFEND');this.s.pendingAIBridge={mode:'defense',afterEventId:this.ver,attackCard:cp(atk),damage:d,owner:'ai'};return this.check()}let n=this.name(this.s.ai),v=c.value;this.emit('aiDefend',`AI打出${n} ${v}牌进行防御`,c);this.announceAIColor(c);let judged=this.defenseJudge('ai',c,d),b=0,remaining,desc='';
      if(judged){remaining=Math.max(0,judged.remaining);desc='AI完成防御判定'}
      else{let m=CharacterRegistry.get(n);if(m){let r=m.defend(this,n,v,d,c,this.s.ai,this.s.player,'ai',this.effective(atk),{hurt:(x,n,b)=>this.hurt(x,n,b),heal:(x,n,k)=>this.heal(x,n,k),draw:(w,n,an)=>this.draw(w,n,an),burn:(x,n)=>this.burn(x,n),bleed:(x,n)=>this.bleed(x,n),poison:(x,n)=>this.poison(x,n),counter:(x,n)=>this.counterAttack(this.s.ai,x,n),cancelAttackDebuffs:(o,r)=>this.cancelAttackDebuffs(o,r),clearDebuffs:x=>this.clearDebuffs(x),addGuard:(x,n)=>this.addGuard(x,n)});if(r){remaining=r.remaining;desc=r.desc}}if(desc===''){b=c.isNumberCard?(c.value===1?Math.ceil(d/2):0):0;remaining=Math.max(0,d-b);desc=this.s.ai.name+'抵消'+b+'点伤害，剩余'+remaining+'点待结算'}}
      if(!judged)this.emit('desc',desc);
      this.deferSettlement('PLAYER_ATTACK',remaining,c.isNumberCard&&c.value<=2?this.s.ai.bleed:0)
    }else{
      this.emit('desc',frozen?'AI处于冷冻状态，无法防御蓝色攻击':(asleep?'AI处于[沉睡]，无法防御':'AI根据防御策略选择跳过'));
      this.deferSettlement('PLAYER_ATTACK',d,0)
    }
    
    return this.check()
    };

  Engine.prototype._checkInvariants=function(reason='manual'){
    const checker=window.CombatInvariants;
    if(!checker||typeof checker.check!=='function')return {ok:true,reason,errors:[]};
    // A few skills temporarily hold cards outside a physical pile while a
    // dialog/animation is open (Chan 5 reorder, Chan/Saiki keep-or-discard,
    // and similar reveal choices).  Keep checking topology and duplicates,
    // but defer the "missing card" part until the staged card is returned.
    const s=this.s||{};
    const staged=!!(
      (Array.isArray(s.chanFiveCards)&&s.chanFiveCards.length) ||
      s.chanFourSwapDrawn || s.chanSevenChosenCard || s.saikiThreeDrawn
    );
    this.lastInvariantReport=checker.check(this,reason,{transient:reason==='draw'||reason==='discard'||staged});
    return this.lastInvariantReport;
  };
  window.Engine=Engine;
})();
