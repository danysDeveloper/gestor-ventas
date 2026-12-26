import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiModalHostComponent } from './shared/ui/modal-host.component';

@Component({
  imports: [RouterOutlet, UiModalHostComponent],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
