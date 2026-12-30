import { GoogleDriveModule } from '../google-drive/google-drive.module';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';

@Module({
  imports: [PrismaModule, GoogleDriveModule],
  controllers: [ContentController],
  providers: [ContentService],
})
export class ContentModule {}
