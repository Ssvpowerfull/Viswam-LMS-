import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '../src/components/ui/select';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '../src/components/ui/dropdown-menu';
import { Button } from '../src/components/ui/button';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription, DialogClose } from '../src/components/ui/dialog';
import { Popover, PopoverTrigger, PopoverContent } from '../src/components/ui/popover';
import { VdFilterDropdown } from '../src/components/desktop/ui/premium';
import '../src/index.css';

function Controls() {
  const [selected, setSelected] = useState('one');
  const [clicks, setClicks] = useState(0);
  const [dialogSelected, setDialogSelected] = useState('three');
  return <div data-fullscreen style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'white', padding: 40 }}>
    <Select value={selected} onValueChange={setSelected}>
      <SelectTrigger aria-label="Fullscreen category" className="w-64"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="one">Category one</SelectItem><SelectItem value="two">Category two</SelectItem></SelectContent>
    </Select>
    <DropdownMenu><DropdownMenuTrigger asChild><Button className="mt-8">Actions</Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onSelect={() => setClicks((n) => n + 1)}>Run action</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
    <Button className="mt-8 block" onClick={() => setClicks((n) => n + 1)}>Normal button</Button>
    <output data-selected={selected} data-dialog={dialogSelected} data-clicks={clicks}>{selected} / {clicks}</output>
    <Dialog><DialogTrigger asChild><Button aria-label="Open dialog">Dialog</Button></DialogTrigger>
      <DialogContent><DialogTitle>Control test</DialogTitle><DialogDescription>Synthetic dialog controls</DialogDescription>
        <Select value={dialogSelected} onValueChange={setDialogSelected}>
          <SelectTrigger aria-label="Dialog category"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="three">Category three</SelectItem><SelectItem value="four">Category four</SelectItem></SelectContent>
        </Select>
        <VdFilterDropdown label="Report filter" value={dialogSelected} options={[{value:'three',label:'Category three'},{value:'four',label:'Category four'}]} onChange={setDialogSelected} />
        <DialogClose asChild><Button aria-label="Close dialog">Done</Button></DialogClose>
      </DialogContent>
    </Dialog>
    <Popover><PopoverTrigger asChild><Button aria-label="Open popover">More controls</Button></PopoverTrigger>
      <PopoverContent><Button aria-label="Popover action" onClick={() => setClicks((n) => n + 1)}>Run popup action</Button></PopoverContent>
    </Popover>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Controls />);
