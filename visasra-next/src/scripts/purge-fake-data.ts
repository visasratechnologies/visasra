import { prisma } from '../lib/prisma';

async function main() {
  console.log('=== STARTING PURGE OF FAKE / TEST DATA IN SUPABASE ===\n');

  // 1. Purge all test CartItem rows
  const deletedCartItems = await prisma.cartItem.deleteMany({});
  console.log(`✓ Deleted ${deletedCartItems.count} stuck/test cart items (including Cooker for hare.insurence@gmail.com).`);

  // 2. Delete fake Demo Balance Top-up transactions and related test slot fee debits
  const deletedDemoTx = await prisma.walletTransaction.deleteMany({
    where: {
      OR: [
        { note: { contains: 'Visasra Demo Balance Top-up' } },
        { note: { contains: 'Demo', mode: 'insensitive' } },
      ],
    },
  });
  console.log(`✓ Deleted ${deletedDemoTx.count} fake demo wallet transactions.`);

  // 3. Reset test accounts that had 50000 demo balances
  // harenagula@gmail.com: real deposits = 1 Razorpay deposit of ₹1
  await prisma.walletTransaction.deleteMany({
    where: {
      user: { email: 'harenagula@gmail.com' },
      note: { contains: 'Slot Booking Fee for Dedicated Shopper' },
    },
  });
  await prisma.user.updateMany({
    where: { email: 'harenagula@gmail.com' },
    data: { walletBalance: 1.00 },
  });
  console.log('✓ Reset harenagula@gmail.com wallet balance to ₹1.00 (legitimate Razorpay balance).');

  // satwikaboinpally@gmail.com: real balance = ₹33.00 (₹282 + ₹1 - ₹250)
  await prisma.user.updateMany({
    where: { email: 'satwikaboinpally@gmail.com' },
    data: { walletBalance: 33.00 },
  });
  console.log('✓ Reset satwikaboinpally@gmail.com wallet balance to ₹33.00 (legitimate balance).');

  // devarakondamanognya@gmail.com: reset from 50000 to 0
  await prisma.user.updateMany({
    where: { email: 'devarakondamanognya@gmail.com' },
    data: { walletBalance: 0.00 },
  });
  console.log('✓ Reset devarakondamanognya@gmail.com wallet balance to ₹0.00.');

  // akkulasaikiran1@gmail.com: reset from 50000 to 0
  await prisma.user.updateMany({
    where: { email: 'akkulasaikiran1@gmail.com' },
    data: { walletBalance: 0.00 },
  });
  console.log('✓ Reset akkulasaikiran1@gmail.com wallet balance to ₹0.00.');

  // reviewer@visasra.com: delete test account
  const deletedReviewer = await prisma.user.deleteMany({
    where: { email: 'reviewer@visasra.com' },
  });
  console.log(`✓ Removed test account reviewer@visasra.com (${deletedReviewer.count} user deleted).`);

  // 4. Delete old expired OtpVerification records
  const deletedOtps = await prisma.otpVerification.deleteMany({
    where: {
      expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });
  console.log(`✓ Cleaned up ${deletedOtps.count} expired OTP verifications.`);

  console.log('\n=== PURGE COMPLETE! SUPABASE DATABASE IS CLEAN ===');
}

main().catch(console.error).finally(() => prisma.$disconnect());
