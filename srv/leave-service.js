const cds = require('@sap/cds');
const { SELECT, UPDATE } = cds;

module.exports = cds.service.impl(async function () {

    const { LeaveRequests, EmployeeLeaveBalance, Employees } = this.entities;

    this.before('CREATE', 'Employees', async (req) => {

    const { email } = req.data;

    const existing = await SELECT.one
        .from(Employees)
        .where({ email });

    if (existing) {
        return req.error(400, 'Employee with this email already exists');
    }

});

    this.before('CREATE', 'EmployeeLeaveBalance', async (req) => {

    const { employee_ID, leaveType_ID } = req.data;

    const existing = await SELECT.one
        .from(EmployeeLeaveBalance)
        .where({
            employee_ID,
            leaveType_ID
        });

    if (existing) {
        return req.error(400, 'Balance already exists for this employee and leave type');
    }

});

    this.on('approve', 'LeaveRequests', async (req) => {

    const requestID = req.params[0].ID;

    const request = await SELECT.one
        .from(LeaveRequests)
        .where({ ID: requestID });

    if (!request) {
    return req.error(404, 'Leave request not found');
    }

    if (request.status !== 'Pending') {
    return req.error(400, 'Only pending requests can be approved');
    }

    const start = new Date(request.startDate);
    const end = new Date(request.endDate);

    const diffTime = end - start;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    const balance = await SELECT.one
        .from(EmployeeLeaveBalance)
        .where({
            employee_ID: request.employee_ID,
            leaveType_ID: request.leaveType_ID
    });

    if (!balance) {
        return req.error(404, 'Leave balance record not found');
    }

    if (balance.remainingDays < diffDays) {
        return req.error(400, 'Insufficient leave balance');
    }

    await UPDATE(EmployeeLeaveBalance)
    .set({ remainingDays: balance.remainingDays - diffDays })
    .where({ ID: balance.ID });

    await UPDATE(LeaveRequests)
    .set({ status: 'Approved' })
    .where({ ID: requestID });

    return 'Leave request approved successfully';

});

    this.on('reject', 'LeaveRequests', async (req) => {

    const requestID = req.params[0].ID;

    const request = await SELECT.one
        .from(LeaveRequests)
        .where({ ID: requestID });

    if (!request) {
        return req.error(404, 'Leave request not found');
    }

    if (request.status !== 'Pending') {
        return req.error(400, 'Only pending requests can be rejected');
    }

    await UPDATE(LeaveRequests)
        .set({ status: 'Rejected' })
        .where({ ID: requestID });

    return 'Leave request rejected successfully';
});

});