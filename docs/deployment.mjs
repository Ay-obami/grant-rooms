// This manifest is deliberately checked into source. Never accept RPC or
// contract package overrides from query strings or untrusted browser storage.
// V2 requires fresh, independently verified testnet deployment and new proof.
export const deployment = Object.freeze({
  version:'onyx-v1',
  chainId:'onyx-1',
  rpc:'https://rpc.onyx.testnets.gno.land:443',
  realm:'gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms',
  vendor:'gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantvendor',
  ledgerWeb:'https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantviews',
  sourceCommit:'67ba7bd3dac2db99d2b0f8997b8f775b056fe6cf',
  ledgerSourceCommit:'8e891e91b6662afdc439178d19240e2d59779d04',
  rpcFallbacks:Object.freeze(['https://rpc.latest.testnets.gno.land:443']),
  minimumHeight:'1766192', requireLivePackages:true,
  lifecycle:false, indexedDiscovery:false, requestKeys:false, batches:false,
})
