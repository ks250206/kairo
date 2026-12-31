* Buffered RC stage
.include values.inc
.subckt filter input output params: scale=1
R1 input tap {base_r * scale}
C1 tap 0 {tau / base_r}
Ebuf output 0 tap 0 1
.ends
