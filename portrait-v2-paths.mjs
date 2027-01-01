const localPaths=new Map([['/assets/agent-portrait/axi','/assets/identity-portraits-v2/axi.webp'],['/assets/agent-portrait/oni','/assets/identity-portraits-v2/oni.webp']]);
export const portraitV2Path=path=>localPaths.has(path);
export const portraitV2BridgePath=path=>localPaths.get(path)??null;
export const portraitV2Selected=env=>env.JONAXI_PORTRAITS_V2_DISPLAY==='true';
export const portraitV2Enabled=env=>portraitV2Selected(env)&&env.JONAXI_TEST_MODE!=='true'&&env.JONAXI_PWA_ROUTING_ACTIVE==='true'&&env.COUNCIL_OWNER_DB_PINNED==='true'&&(env.JONAXI_PORTRAITS_V2_INSTALL===undefined||env.JONAXI_PORTRAITS_V2_INSTALL==='false');
// Only these exact static local image/CSS asset references are adapted. No remote URL, query,
// identity, button or navigation rewrite; the dedicated owner-gated GET remains the only reader.
export function rewritePortraitV2References(html){
 return html.replace(/(url\((['"]?))\/(?:app\/(?:conseil|dialogue|oni)\/)?assets\/identity-portraits-v2\/(axi|oni)\.webp\2\)/g,(_,prefix,quote,role)=>prefix+'/assets/agent-portrait/'+role+quote+')')
  .replace(/(^|[\s<])(src=)(['"])\/assets\/identity-portraits-v2\/(axi|oni)\.webp\3/g,(_,space,prefix,quote,role)=>space+prefix+quote+'/assets/agent-portrait/'+role+quote);
}
