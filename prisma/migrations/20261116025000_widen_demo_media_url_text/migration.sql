-- Widen DemoProduceListing.mediaUrl to TEXT so uploaded crop photo/video data URLs can be stored and previewed by the Human Inspector
ALTER TABLE "DemoProduceListing" ALTER COLUMN "mediaUrl" TYPE TEXT;
