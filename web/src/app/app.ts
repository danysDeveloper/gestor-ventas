import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiModalHostComponent } from './shared/ui/modal-host.component';
import { UiToastsComponent } from './shared/ui/toasts.component';

@Component({
  imports: [RouterOutlet, UiModalHostComponent, UiToastsComponent],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
