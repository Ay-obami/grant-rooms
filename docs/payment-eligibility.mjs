// Display checks only; the contract and fresh-wallet signing checks remain authoritative.
export function paymentEligibility({invoice,room,balance,lifecycle,wallet,walletOnly=false}){
  const blocked=message=>({blocked:true,message,tone:'warning'})
  if(invoice.state==='voided')return blocked('This invoice is voided. It cannot be paid.')
  if(invoice.state==='paid')return {blocked:true,message:'Payment already confirmed. This invoice cannot be paid again.',tone:'positive'}
  if(invoice.state!=='open')return blocked('This invoice is not open for payment.')
  if(!room)return blocked('Select a room and find the invoice to review payment.')
  if(room.treasury!==invoice.room)return blocked('This invoice belongs to a different room. Select its authorized grant room.')
  if(lifecycle&&(lifecycle.closed==='1'||lifecycle.frozen==='1'))return blocked('This room is closed or spending is paused.')
  if(!balance||balance.available==null)return blocked('Available funding is unknown. Find the invoice again.')
  if(BigInt(balance.available)<BigInt(invoice.amount))return blocked('Insufficient available funding in this room.')
  if(walletOnly&&wallet?.state!=='connected')return blocked('Connect or unlock Adena on Onyx to review payment.')
  if(wallet?.state==='connected'&&wallet.address!==room.manager)return blocked('Your connected wallet is not the assigned manager of this grant room. Switch to the assigned manager.')
  if(lifecycle&&BigInt(lifecycle.approvalThreshold)>0n&&BigInt(invoice.amount)>=BigInt(lifecycle.approvalThreshold))return {blocked:false,message:'Owner approval is required for this invoice. Adena will check the current approval before signing.',tone:'warning'}
  return {blocked:false,message:'Ready to review. Payment will come from the selected room treasury.',tone:'positive'}
}
