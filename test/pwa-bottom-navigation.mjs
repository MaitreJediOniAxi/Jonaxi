import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationShell} from '../pwa-navigation.mjs';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';
import {nativeCards} from '../web-shell/native-navigation.mjs';
test('Exactly one private module navigation receives lower fixed CSS, only standalone recognized shell',()=>{
 for(const label of ['Raccourcis JONAXI','Navigation JONAXI']){
  const html='<html><body><main><textarea id="draft"></textarea><button id="send">Envoyer</button></main><nav aria-label="'+label+'"><a href="/retour">Accueil</a><a href="/modules/actions">Actions</a><a href="/modules/conseil">Conseil</a></nav></body></html>';
  const standalone=navigationShell(html,'dialogue-private',false);assert.equal((standalone.match(/<nav\b/g)||[]).length,1);assert.match(standalone,/id="jonaxi-bottom-navigation"/);assert.match(standalone,/position:fixed!important;top:auto!important;bottom:0/);assert.match(standalone,/--jonaxi-nav-height/);assert.match(standalone,/--jonaxi-nav-lift/);assert.match(standalone,/href="\/cockpit\?fresh=1"/);assert.match(standalone,/href="\/cockpit\?fresh=1&open=actions"/);assert.match(standalone,/href="\/app\/conseil\/"/);assert.match(standalone,/id="draft"/);assert.match(standalone,/id="send"/);assert.doesNotMatch(navigationShell(html,'dialogue-private',true),/id="jonaxi-bottom-navigation"/);
 }
 assert.doesNotMatch(navigationShell('<body><nav>Other</nav></body>','dialogue-private'),/id="jonaxi-bottom-navigation"/);
});
test('Native home routes and single bottom bar remain unchanged',()=>{
 const html=cockpitMarkup();assert.equal(nativeCards.length,13);assert.equal((html.match(/navBtn\('home','Accueil'/g)||[]).length,1);assert.match(html,/nativeNavigationClick\(e,a,location.origin,jonaxiNativePaths\)/);assert.match(html,/pwaInternalUntil=Date\.now\(\)\+2000/);assert.match(html,/lock\('background'\)/);
});
