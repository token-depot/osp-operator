$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$opt=$env:OSP_OPTIONS | ConvertFrom-Json
$disks=@($opt.rows | Where-Object {$_})
$f=New-Object Windows.Forms.Form
$f.Text='Token Depot  |  Indexer Setup'
$f.ClientSize=New-Object Drawing.Size(666,592)
$f.MinimumSize=New-Object Drawing.Size(682,470)
$f.MaximizeBox=$false
$f.StartPosition='CenterScreen'
$f.AutoScroll=$true
$f.Font=New-Object Drawing.Font('Segoe UI',10)
$f.BackColor=[Drawing.Color]::FromArgb(246,249,251)
$f.ForeColor=[Drawing.Color]::FromArgb(20,41,68)
function Field($type,$caption,$x,$y,$w,$h){
 $t=New-Object "Windows.Forms.$type"
 $t.SetBounds($x,$y,$w,$h)
 $t.Text=$caption
 $f.Controls.Add($t)
 return $t
}
function ListBoxFor($x,$y,$w,$entries){
 $list=Field ComboBox '' $x $y $w 30
 $list.DropDownStyle='DropDownList'
 foreach($line in $entries){$null=$list.Items.Add($line)}
 return $list
}
$null=Field Label 'TOKEN DEPOT     /     WINDOWS 11                                      0.4.0 RC3    Pilot' 24 15 620 22
$header=Field Label 'Set up your Indexer' 22 39 614 42
$header.Font=New-Object Drawing.Font('Segoe UI Semibold',20)
$notice='Already running v2.3? Choose Indexer only. With just MyKAI v2.1, choose Node + Indexer.'
if($opt.hasPilot){$notice='Existing Mainnet service detected. Use Indexer only with a compatible v2.3 node.'}
if($opt.existing -eq 'MyKAI'){$notice='MyKAI detected. Its files and settings stay in place. '+$notice}
$null=Field Label $notice 24 85 615 49
$null=Field Label 'Components' 24 139 290 22
$product=ListBoxFor 24 163 294 @('Indexer only','Node + Indexer')
$product.SelectedIndex=0
$null=Field Label 'Kaspa network' 340 139 296 22
$net=ListBoxFor 340 163 300 @('Mainnet','Testnet-10','Both networks')
$net.SelectedIndex=0
$null=Field Label 'Data drive for new services   /   Local fixed NTFS' 24 201 612 22
$drive=ListBoxFor 24 225 616 @()
foreach($v in $disks){
 $null=$drive.Items.Add(('{0}     {1:N2} TB total      {2:N0} GB free' -f $v.drive,($v.size/1e12),($v.free/1e9)))
}
$space=Field Label '' 24 258 616 25
$null=Field Label 'Local v2.3 node   /   Borsh' 124 291 245 23
$null=Field Label 'Independent v2.3 witness   /   Borsh' 375 291 265 23
$null=Field Label 'Mainnet' 24 320 99 27
$main=Field TextBox 'ws://127.0.0.1:38110/' 124 316 240 28
$mw=Field TextBox '' 375 316 265 28
$null=Field Label 'Testnet-10' 24 360 99 27
$test=Field TextBox 'ws://127.0.0.1:38210/' 124 356 240 28
$tw=Field TextBox '' 375 356 265 28
$null=Field Label 'Ask an independent operator for a secure wss://host:port address. A local ws://127.0.0.1:port tunnel to that operator also works. Both sources must sync before indexing begins.' 24 398 614 53
$null=Field Label 'Actions below apply only to selected services installed by this setup. Removing services keeps your databases and keys. Status shows all networks.' 24 463 612 50
function RefreshFields {
 $pair=$product.SelectedIndex -eq 1
 $a=$net.SelectedIndex -ne 1
 $b=$net.SelectedIndex -ne 0
 $main.Enabled=$a -and !$pair
 $test.Enabled=$b -and !$pair
 $mw.Enabled=$a
 $tw.Enabled=$b
 if($pair){$main.Text='ws://127.0.0.1:38110/';$test.Text='ws://127.0.0.1:38210/'}
 $amount=20+((16+100*[int]$pair)*(1+[int]($a -and $b)))
 $space.Text="Select a drive with $amount GiB free. Program files stay on the system disk."
 if(!$disks.Count){$space.Text='No eligible drive found. Connect a fixed NTFS drive and reopen Setup.'}
}
$net.add_SelectedIndexChanged({RefreshFields})
$product.add_SelectedIndexChanged({RefreshFields})
RefreshFields
$script:answer=''
function Submit($action){
 if($action -eq 'install'){
  if($drive.SelectedIndex -lt 0){$null=[Windows.Forms.MessageBox]::Show('Please select a data drive.');return}
  if(($mw.Enabled -and !$mw.Text.Trim()) -or ($tw.Enabled -and !$tw.Text.Trim())){
    $null=[Windows.Forms.MessageBox]::Show('Enter an independent Borsh witness for each selected network.');return
  }
 }
 $v=$null
 if($drive.SelectedIndex -ge 0){$v=$disks[$drive.SelectedIndex]}
 $script:answer=@{action=$action;product=@('indexer','both')[$product.SelectedIndex];network=@('mainnet','testnet-10','both')[$net.SelectedIndex];drive=$v.drive;volume=$v.volume;sources=@{mainnet=@{primary=$main.Text.Trim();witness=$mw.Text.Trim()};'testnet-10'=@{primary=$test.Text.Trim();witness=$tw.Text.Trim()}}} | ConvertTo-Json -Depth 5 -Compress
 $f.Close()
}
$x=24
foreach($action in @('Status','Pause','Resume','Remove','Install')){
 $w=105
 if($action -eq 'Install'){$w=156}
 $btn=Field Button $action $x 529 $w 40
 $btn.Tag=$action.ToLowerInvariant()
 $btn.FlatStyle='Flat'
 $btn.FlatAppearance.BorderColor=[Drawing.Color]::FromArgb(180,196,209)
 if($action -eq 'Install'){
  $btn.BackColor=[Drawing.Color]::FromArgb(4,91,94)
  $btn.ForeColor=[Drawing.Color]::White
 }
 $btn.add_Click({Submit $this.Tag})
 $x+=$w+10
}
$null=$f.ShowDialog()
$f.Dispose()
if($script:answer){[Console]::WriteLine($script:answer)}
