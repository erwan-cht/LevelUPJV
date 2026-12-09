-- AlterTable
ALTER TABLE "User" ADD COLUMN     "hatId" TEXT NOT NULL DEFAULT 'hat-aucun',
ADD COLUMN     "outfitId" TEXT NOT NULL DEFAULT 'outfit-tshirt',
ADD COLUMN     "showCharacter" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "skinId" TEXT NOT NULL DEFAULT 'skin-classique';

