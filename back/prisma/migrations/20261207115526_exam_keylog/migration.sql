-- CreateTable
CREATE TABLE "ExamKeylog" (
    "id" SERIAL NOT NULL,
    "examId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "challengeId" INTEGER NOT NULL,
    "batchId" TEXT NOT NULL,
    "firstAt" TIMESTAMP(3) NOT NULL,
    "events" JSONB NOT NULL,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "pasteCount" INTEGER NOT NULL DEFAULT 0,
    "pasteMax" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamKeylog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamKeylog_examId_userId_challengeId_firstAt_idx" ON "ExamKeylog"("examId", "userId", "challengeId", "firstAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamKeylog_examId_userId_batchId_key" ON "ExamKeylog"("examId", "userId", "batchId");

-- AddForeignKey
ALTER TABLE "ExamKeylog" ADD CONSTRAINT "ExamKeylog_examId_fkey" FOREIGN KEY ("examId") REFERENCES "ExamSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamKeylog" ADD CONSTRAINT "ExamKeylog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
