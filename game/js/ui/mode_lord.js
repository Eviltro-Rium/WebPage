(function(){
  GameUI.prototype._startGameLord=async function(){
    try {
      console.log('[Lord] _startGameLord starting');
      await Bridge.call('selectMode',{mode1v2:true,mode:'lord'});
      console.log('[Lord] selectMode done');
      const result=await Bridge.call('selectCharacters1v2',{player:this._selectedPlayerChar,ai:this._selectedAIChar,ai2:this._selectedAI2Char,mode:'lord'});
      console.log('[Lord] selectCharacters1v2 result:', result?.error || 'ok', 'isLord:', result?.isLord);
      if(result.error){this.showError(result.error);return}
      this.state=result;this.selectScreen.classList.remove('active');this.gameScreen.classList.add('active');
      this._buildGameScreen1v2();this.updateDisplay();await this._playOpeningEvents();this._startPolling()
    } catch(e) {
      console.error('[Lord] _startGameLord error:',e);
      this.showError('启动领主模式失败: '+e.message);
    }
  };

})();
