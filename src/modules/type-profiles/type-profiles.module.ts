import { Global, Module } from '@nestjs/common';

import { PersonalizationEngineService } from './personalization-engine.service';
import { TypeProfileLoaderService } from './type-profile-loader.service';

@Global()
@Module({
  providers: [TypeProfileLoaderService, PersonalizationEngineService],
  exports: [TypeProfileLoaderService, PersonalizationEngineService],
})
export class TypeProfilesModule {}
