import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { GlobalLoadingComponent } from './shared/ui/global-loading.component';
import { UiModalHostComponent } from './shared/ui/modal-host.component';

@Component({
  imports: [RouterOutlet, UiModalHostComponent, GlobalLoadingComponent],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
