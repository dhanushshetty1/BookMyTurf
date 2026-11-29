-- Razorpay customer per player, so checkout can offer their saved payment methods.
ALTER TABLE "User" ADD COLUMN "razorpayCustomerId" TEXT;
