import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { GoogleDriveService } from './google-drive.service';
import { DriveCopyService } from './drive-copy.service';
import { AdminGoogleDriveController, GoogleDriveCallbackController } from './google-drive.controller';

@Module({
  imports: [PrismaModule],
  controllers: [AdminGoogleDriveController, GoogleDriveCallbackController],
  providers: [GoogleDriveService, DriveCopyService],
  exports: [DriveCopyService],
})
export class GoogleDriveModule {}
