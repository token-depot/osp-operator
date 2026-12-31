$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$opt=$env:OSP_OPTIONS | ConvertFrom-Json
$disks=@($opt.rows | Where-Object {$_})
$form=New-Object Windows.Forms.Form
$form.Text='Token Depot  |  Mainnet Setup'
$form.ClientSize=New-Object Drawing.Size(616,546)
$form.MinimumSize=New-Object Drawing.Size(588,450)
$form.StartPosition='CenterScreen'
$form.AutoScroll=$true
$form.MaximizeBox=$false
$form.BackColor=[Drawing.Color]::FromArgb(246,249,251)
$form.ForeColor=[Drawing.Color]::FromArgb(20,41,68)
$form.Font=New-Object Drawing.Font('Segoe UI',10)
function Field($type,$caption,$x,$y,$width,$height){
 $item=New-Object "Windows.Forms.$type"
 $item.SetBounds($x,$y,$width,$height)
 $item.Text=$caption
 $form.Controls.Add($item)
 return $item
}
$teal=[Drawing.Color]::FromArgb(4,93,92)
$badge=Field Label 'TOKEN DEPOT     /     MAINNET                                       WINDOWS 11' 26 18 560 24
$badge.ForeColor=$teal
$heading=Field Label $opt.title 24 47 572 45
$heading.Font=New-Object Drawing.Font('Segoe UI Semibold',19)
$null=Field Label $opt.message 26 100 560 76
$null=Field Label 'Where should we save your new data?' 26 190 560 29
$drive=Field ComboBox '' 26 222 560 34
$drive.DropDownStyle='DropDownList'
foreach($d in $disks){
 $null=$drive.Items.Add(('{0}    {1:N2} TB total       {2:N0} GB free' -f $d.drive,($d.size/1e12),($d.free/1e9)))
}
$hint=Field Label ("Choose a drive with at least "+$opt.gib+" GiB free. Your files stay in place.") 26 265 560 54
$hint.ForeColor=$teal
$null=Field Label 'Automatic verification' 26 327 560 26
$null=Field Label 'Setup checks Mainnet data with Token Depot over the Internet. No address, account or wallet is required. New services start when Windows starts.' 26 356 565 83
$more=Field Button 'More options' 26 468 139 46
$status=Field Button 'Check status' 178 468 146 46
$install=Field Button 'Install' 405 468 181 46
foreach($button in @($more,$status,$install)){$button.FlatStyle='Flat';$button.FlatAppearance.BorderColor=[Drawing.Color]::FromArgb(190,205,216)}
$script:answer=''
function UpdateDrive {
 $n=$drive.SelectedIndex
 $install.Enabled=(!$opt.blocked -and $n -ge 0 -and $disks[$n].free -ge ($opt.gib*1GB))
 if($install.Enabled){
   $install.BackColor=$teal
   $install.ForeColor=[Drawing.Color]::White
   $hint.Text='Ready. Only new data will go on '+$disks[$n].drive+'  Program files stay on the system drive.'
 }else{
   $install.BackColor=[Drawing.Color]::FromArgb(230,236,242)
   $install.ForeColor=[Drawing.Color]::Gray
   if($opt.blocked){$hint.Text='Use Check status or More options to manage an existing installation.'}
   elseif(!$disks.Count){$hint.Text='Connect a fixed NTFS drive, then reopen Setup. Do not format a drive containing files.'}
   elseif($n -ge 0){$hint.Text='This drive needs at least '+$opt.gib+' GiB free. Choose another drive.'}
 }
}
$drive.Enabled=!$opt.blocked
$drive.add_SelectedIndexChanged({UpdateDrive})
$more.add_Click({$script:answer='more';$form.Close()})
$status.add_Click({$script:answer='status';$form.Close()})
$install.add_Click({
 if(!$install.Enabled -or $drive.SelectedIndex -lt 0){return}
 $d=$disks[$drive.SelectedIndex]
 $script:answer=@{drive=$d.drive;volume=$d.volume}|ConvertTo-Json -Compress
 $form.Close()
})
UpdateDrive
$form.add_Shown({$form.TopMost=$true;$form.Activate();$form.BringToFront();$form.TopMost=$false})
$null=$form.ShowDialog()
$form.Dispose()
if($script:answer){[Console]::WriteLine($script:answer)}
